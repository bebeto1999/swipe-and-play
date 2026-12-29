import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { playPreviewLabel, previewSoundLabel } from '../media/PreviewMedia';
import { createSettingsStore } from '../settings/prefs';
import { GameCard, type GameCardProps, type PreviewEnv } from './GameCard';

// Part 5b: a Studio game with its creator's preview video plays it in the card's media area before Tap to play, the way a
// clip game plays its clip: poster first, with its sound and looping while active, the host held until Play, a sound toggle (and, under
// Save data, "Play preview") whose taps never start the game. The game side is played as in GameCard.test.tsx.

const GAMES = 'http://games.test';
const ID = 'u-0123456789ab';
const VIDEO_KEY = `creator/${ID}/preview.0123abcd.mp4`;
const POSTER_KEY = `creator/${ID}/poster.89abcdef.webp`;
const STUDIO: CatalogEntry = {
  id: ID,
  source: 'submitted',
  template: 'html5',
  category: 'timing',
  title: 'Moon Hop',
  creator: 'mia_plays',
  creatorHandle: 'mia_plays',
  tags: [],
  length: 'short',
  url: `${GAMES}/u/${ID}/`,
  build: `/u/${ID}/`,
  added: '2026-12-08',
  studio: true,
  previewVideo: VIDEO_KEY,
  poster: POSTER_KEY,
};
/** A catalog game with a recorded clip (step 22). */
const CLIPPED: CatalogEntry = {
  id: 'dune-dash',
  template: 'runner',
  title: 'Dune Dash',
  creator: 'Studio SAP',
  tags: ['runner'],
  length: 'short',
  url: '/catalog/dune-dash.json',
  build: '/builds/dune-dash/',
  preview: { clips: ['/catalog/assets/dune-dash/preview.mp4'], poster: '/catalog/assets/dune-dash/poster.svg', seconds: 7 },
};
const MOVING: PreviewEnv = { reducedMotion: false, saveData: false };

let play: ReturnType<typeof vi.fn>;
let pause: ReturnType<typeof vi.fn>;
beforeEach(() => {
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play as unknown as HTMLMediaElement['play']);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause as unknown as HTMLMediaElement['pause']);
});
afterEach(() => vi.restoreAllMocks());

function mount(props: Partial<GameCardProps> = {}) {
  const utils = render(<GameCard entry={STUDIO} gamesOrigin={GAMES} previewEnv={MOVING} tutorial={null} {...props} />);
  const card = screen.getByTestId('game-card');
  const win = document.querySelector('iframe')?.contentWindow ?? null;
  const posted: unknown[] = [];
  if (win) vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void ((message as { type: string }).type === 'sap:wake' || posted.push(message))) as typeof win.postMessage);
  const fromGame = (data: unknown) => {
    if (!win) throw new Error('no game frame to speak for');
    act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  };
  const ready = () => fromGame({ type: 'sap:ready', needsVerticalInput: false });
  const phase = () => card.getAttribute('data-phase');
  const held = () => card.querySelector('[data-testid="game-host"]')?.getAttribute('data-held');
  const box = () => card.querySelector('[data-testid="preview-media"]');
  const video = () => card.querySelector('video');
  return { ...utils, card, posted, fromGame, ready, phase, held, box, video };
}

describe('GameCard: a creator’s preview video (part 5b)', () => {
  it('plays it with its sound and looping over its poster while active, the host held until Play; the first play frame takes over', () => {
    const { card, posted, ready, fromGame, phase, held, box, video } = mount();
    expect(card.getAttribute('data-preview')).toBe('clip');
    expect(card.getAttribute('data-clip')).toBe('playing');
    const poster = box()?.querySelector('img');
    expect(poster?.getAttribute('src')).toBe(`${location.origin}/${POSTER_KEY}`);
    expect(card.querySelectorAll('img[src$="poster.89abcdef.webp"]'), 'one poster: the box draws it').toHaveLength(1);
    expect(card.classList.contains('card--covered')).toBe(true);
    const el = video();
    expect(el?.getAttribute('src')).toBe(`${location.origin}/${VIDEO_KEY}`);
    expect(el?.muted, '2026-12-22: sound is on by default').toBe(false);
    expect(el?.loop).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
    expect(card.querySelectorAll('video'), 'no catalog clip beside it').toHaveLength(1);
    expect(held()).toBe('true');
    ready();
    expect(posted, 'told nothing until Play').toEqual([]);
    expect(phase()).toBe('preview');

    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
    expect(screen.queryByTestId('preview-sound'), 'quiet once the game starts').toBeNull();
    expect(box(), 'it covers the gap until the game has drawn').not.toBeNull();
    fromGame({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } });
    expect(box()).toBeNull();
  });

  it('its sound toggle sits above the tap layer and never starts the game; a tap elsewhere on the preview does', () => {
    const { card, posted, ready, phase, video } = mount();
    ready();
    const sound = screen.getByRole('button', { name: previewSoundLabel('Moon Hop') });
    act(() => sound.click());
    expect(sound.getAttribute('aria-pressed')).toBe('false');
    expect(video()?.muted).toBe(true);
    act(() => sound.click());
    expect(video()?.muted).toBe(false);
    expect(posted).toEqual([]);
    expect(phase()).toBe('preview');
    vi.useFakeTimers();
    try {
      act(() => within(card).getByTestId('card-tap').click());
      act(() => void vi.advanceTimersByTime(1000));
    } finally {
      vi.useRealTimers();
    }
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
  });

  it('pauses when the card leaves and shows the poster on a warm card', () => {
    const { card, rerender, box } = mount({ active: false, warm: true });
    expect(play).not.toHaveBeenCalled();
    expect(box()?.getAttribute('data-state')).toBe('paused');
    rerender(<GameCard entry={STUDIO} gamesOrigin={GAMES} previewEnv={MOVING} tutorial={null} active />);
    expect(play).toHaveBeenCalledTimes(1);
    rerender(<GameCard entry={STUDIO} gamesOrigin={GAMES} previewEnv={MOVING} tutorial={null} active={false} />);
    expect(pause).toHaveBeenCalled();
    expect(box(), 'neither active nor warm: no box').toBeNull();
    expect(card.querySelector('img.card__poster'), 'the poster stays for the swipe back').not.toBeNull();
  });

  it('under Save data: the poster and Play preview until tapped (never starting the game), the host held all along', () => {
    const settings = createSettingsStore({ storage: null, savesData: () => true });
    const { card, posted, ready, phase, held, video, rerender } = mount({ previewEnv: undefined, settings });
    expect(card.getAttribute('data-preview')).toBe('poster');
    expect(video()).toBeNull();
    ready();
    act(() => screen.getByRole('button', { name: playPreviewLabel('Moon Hop') }).click());
    expect(posted).toEqual([]);
    expect(phase()).toBe('preview');
    expect(card.getAttribute('data-preview')).toBe('clip');
    expect(video()).not.toBeNull();
    expect(play).toHaveBeenCalledTimes(1);
    expect(held()).toBe('true');

    // Leaving forgets the tap.
    rerender(<GameCard entry={STUDIO} gamesOrigin={GAMES} settings={settings} tutorial={null} active={false} warm />);
    rerender(<GameCard entry={STUDIO} gamesOrigin={GAMES} settings={settings} tutorial={null} active />);
    expect(card.getAttribute('data-preview')).toBe('poster');
    expect(screen.getByTestId('preview-play')).toBeDefined();
  });

  it('falls back as a clip does: the live preview when it cannot load, the poster when its play is refused', async () => {
    const broken = mount();
    fireEvent.error(broken.video()!);
    expect(broken.card.getAttribute('data-preview')).toBe('live');
    expect(broken.box()).toBeNull();
    expect(broken.card.querySelector('img.card__poster')).not.toBeNull();
    expect(broken.held()).toBeNull();
    broken.ready();
    expect(broken.posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    broken.unmount();

    // Refused with sound and refused muted too (a low-power mode); refused with sound alone, it plays muted (media/previewSound.test.tsx).
    play.mockImplementation(() => Promise.reject(Object.assign(new Error('no autoplay'), { name: 'NotAllowedError' })));
    const refused = mount();
    await act(async () => void (await new Promise((done) => setTimeout(done, 0))));
    play.mockImplementation(() => Promise.resolve());
    expect(refused.card.getAttribute('data-preview')).toBe('poster');
    expect(refused.box()).toBeNull();
    expect(refused.card.querySelector('img.card__poster')).not.toBeNull();
    expect(refused.held()).toBe('true');
  });

  it('the clips’ dev hook turns it off too: the live preview over its poster', () => {
    const { card, video } = mount({ previewEnv: { ...MOVING, clips: false } });
    expect(card.getAttribute('data-preview')).toBe('live');
    expect(video()).toBeNull();
    expect(card.querySelector('img.card__poster')?.getAttribute('src')).toBe(`${location.origin}/${POSTER_KEY}`);
  });
});

describe('GameCard: a catalog clip follows the Save data setting (part 5b)', () => {
  it('the poster alone with Save data on, the clip with it off, whatever the connection said before', () => {
    const settings = createSettingsStore({ storage: null, savesData: () => true });
    const { card, unmount } = mount({ entry: CLIPPED, previewEnv: undefined, settings });
    expect(card.getAttribute('data-preview')).toBe('poster');
    expect(card.querySelector('video')).toBeNull();
    act(() => void settings.set('saveData', false));
    expect(card.getAttribute('data-preview')).toBe('clip');
    expect(card.querySelector('video')).not.toBeNull();
    unmount();
  });
});
