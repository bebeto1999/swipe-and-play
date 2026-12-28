import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { FR } from '../i18n/fr';
import { createPerf } from '../perf/perf';
import { AWAY_CUE, GRACE_MS, GameCard, HANDLE_LABEL, type CardStatus, type GameCardProps, type PreviewEnv } from './GameCard';

// The polishing round (2026-12-28): a game that did not come gets another try, a card says so when its game is still coming, and
// a run waits for the player after a call. The game side is spoken for as in GameCard.test.tsx.

const GAMES = 'http://games.test';
const MOVING: PreviewEnv = { reducedMotion: false, saveData: false };
const ENTRY: CatalogEntry = {
  id: 'dune-dash',
  template: 'runner',
  title: 'Dune Dash',
  creator: 'Studio SAP',
  tags: ['runner'],
  length: 'short',
  url: '/catalog/dune-dash.json',
  build: '/builds/dune-dash/',
  preview: { clip: '/catalog/assets/dune-dash/preview.webm', poster: '/catalog/assets/dune-dash/poster.svg', seconds: 7 },
};
const PAUSE = { type: 'sap:pause' };
const RESUME = { type: 'sap:resume' };

function mount(props: Partial<GameCardProps> = {}) {
  const el = (next: Partial<GameCardProps>) => <GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} tutorial={null} records={null} social={null} {...props} {...next} />;
  const utils = render(el({}));
  const card = screen.getByTestId('game-card');
  /** The frame on the card now (a new try is a new frame), and a voice for its game. */
  const game = () => {
    const iframe = card.querySelector('iframe');
    const win = iframe?.contentWindow;
    if (!win) throw new Error('no game frame');
    const posted: unknown[] = [];
    vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
    const say = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
    return {
      iframe,
      posted,
      say,
      ready: () => say({ type: 'sap:ready', needsVerticalInput: false }),
      drawn: () => say({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } }),
      fail: () => say({ type: 'sap:event', name: 'load-error', data: {} }),
    };
  };
  const button = (name: string) => within(card).getByRole<HTMLButtonElement>('button', { name });
  return {
    ...utils,
    card,
    game,
    button,
    play: () => act(() => button('Play').click()),
    set: (next: Partial<GameCardProps>) => utils.rerender(el(next)),
    phase: () => card.getAttribute('data-phase'),
    ring: () => within(card).queryByTestId('opening'),
  };
}

const line = (name: 'online' | 'offline') => act(() => void window.dispatchEvent(new Event(name)));

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('GameCard: a game that did not come gets another try', () => {
  it('the next card failed while the line was down: arriving on it loads it afresh', () => {
    const { set, game, phase, button, card } = mount({ active: false, warm: true });
    const first = game();
    first.fail();
    set({ active: true, warm: false });
    const again = game();
    expect(again.iframe).not.toBe(first.iframe);
    expect(phase()).toBe('loading');
    expect(within(card).queryByRole('alert')).toBeNull();
    expect(button('Play').disabled).toBe(false);
    again.ready();
    expect(phase()).toBe('preview');
  });

  it('a friend’s target steps aside for the note and its Try again: both have the middle of the card', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(join(__dirname, '..', 'styles', 'feed.css'), 'utf8');
    document.head.append(style);
    try {
      const { game, phase, card } = mount({ challenge: { game: ENTRY.id, target: 1240, id: 'Ab3_x-', issuedAt: 1_763_500_000_000 } });
      const shown = () => getComputedStyle(within(card).getByTestId('challenge-target').parentElement!).display;
      expect(shown()).toBe('grid');
      game().fail();
      expect(phase()).toBe('error');
      expect(shown()).toBe('none');
    } finally {
      style.remove();
    }
  });

  it('the note takes the finger from the frame under it: a swipe moves on, also when the game is played with drags', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(join(__dirname, '..', 'styles', 'feed.css'), 'utf8');
    document.head.append(style);
    try {
      const { game, card } = mount({ entry: { ...ENTRY, handleMode: true } });
      game().fail();
      const cover = within(card).getByRole('alert');
      expect(getComputedStyle(cover).pointerEvents).toBe('auto');
      expect(style.textContent).toMatch(/\.card--error \.card__cover \{[^}]*touch-action: pan-y/);
    } finally {
      style.remove();
    }
  });

  it('the line comes back: a failed game loads afresh; one that still loads does so only when the line was lost on it; one that is there is left alone', () => {
    const { game, phase, play, ring } = mount();
    const first = game();
    line('online'); // the line was never lost (a phone that changes networks says so too)
    expect(game().iframe, 'a download that lives is not started again').toBe(first.iframe);
    line('offline');
    line('online');
    const second = game();
    expect(second.iframe).not.toBe(first.iframe);
    expect(phase()).toBe('loading');
    second.fail();
    expect(phase()).toBe('error');
    line('online');
    const third = game();
    expect(third.iframe).not.toBe(second.iframe);
    expect(phase()).toBe('loading');

    // Tapped while it loads: the tap survives the cut, the run starts when the game is there.
    play();
    line('offline');
    line('online');
    const fourth = game();
    expect(fourth.iframe).not.toBe(third.iframe);
    expect(ring()).not.toBeNull();
    fourth.ready();
    expect(fourth.posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
    fourth.drawn();
    line('offline');
    line('online');
    expect(game().iframe, 'the run goes on').toBe(fourth.iframe);
    expect(phase()).toBe('playing');
  });

  it('Try again on the error: a fresh frame, the clip tried again too, and the tap that asked for the game still stands', () => {
    const perf = createPerf({ timeline: null });
    const { game, phase, play, button, card, ring } = mount({ perf });
    act(() => void card.querySelector('video source')!.dispatchEvent(new Event('error')));
    expect(card.querySelector('video'), 'the clip failed with the line').toBeNull();
    play();
    const first = game();
    first.fail();
    expect(within(card).getByRole('alert').textContent).toContain('The game could not load.');
    expect(button('Play').disabled).toBe(true);
    act(() => button('Try again').click());
    const again = game();
    expect(again.iframe).not.toBe(first.iframe);
    expect(card.querySelector('video')).not.toBeNull();
    expect(phase()).toBe('loading');
    expect(ring(), 'the player already tapped Play').not.toBeNull();
    again.ready();
    expect(again.posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
    again.drawn();
    expect(phase()).toBe('playing');
    expect(perf.samples().filter((s) => s.metric === 'play-start'), 'one run').toHaveLength(1);
  });
});

describe('GameCard: a frame that went takes its word with it', () => {
  it.each(['ready', 'fail'] as const)('the next card (%s), back one, forward again: the tap shows the ring over the new frame', (word) => {
    const { set, game, phase, play, ring, card } = mount({ active: false, warm: true });
    game()[word]();
    set({ active: false, warm: false }); // back one card: no longer the next one
    expect(card.querySelector('iframe')).toBeNull();
    set({ active: false, warm: true });
    set({ active: true, warm: false });
    expect(within(card).queryByRole('alert')).toBeNull();
    play();
    expect(phase()).toBe('loading');
    expect(ring()).not.toBeNull();
  });

  it('a run left mid-game keeps its frame, its picture and its place through the grace', () => {
    vi.useFakeTimers();
    const { set, game, phase, play, card } = mount();
    const run = game();
    run.ready();
    play();
    run.drawn();
    set({ active: false });
    expect(phase()).toBe('paused');
    expect(card.getAttribute('data-revealed')).toBe('true');
    act(() => void vi.advanceTimersByTime(GRACE_MS - 1));
    set({ active: true });
    expect(card.querySelector('iframe')).toBe(run.iframe);
    expect(phase()).toBe('playing');
    expect(run.posted.at(-1)).toEqual(RESUME);
  });

  it('a warm card that waits mounts no game, only its preview, and says its game is still to come', () => {
    const onStatus = vi.fn<(status: CardStatus) => void>();
    const { set, card } = mount({ active: false, warm: true, frameWaits: true, onStatus });
    expect(card.querySelector('iframe')).toBeNull();
    expect(card.getAttribute('data-warm')).toBeNull();
    expect(card.querySelector('video')).not.toBeNull();
    expect(onStatus).toHaveBeenLastCalledWith({ phase: 'preview', handleMode: false, loading: true });
    set({ active: false, warm: true, frameWaits: false, onStatus });
    expect(card.querySelector('iframe')).not.toBeNull();
    expect(card.getAttribute('data-warm')).toBe('true');
  });
});

describe('GameCard: back from a call or a locked screen, the run waits for a tap', () => {
  const page = (state: 'hidden' | 'visible') => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
  };
  const away = () => screen.queryByTestId('away');
  const running = (props: Partial<GameCardProps> = {}) => {
    const utils = mount(props);
    const game = utils.game();
    game.ready();
    utils.play();
    game.drawn();
    return { ...utils, run: game };
  };

  it('hidden during a run: still paused when the page is back, "Tap to go on" over it; the tap is the card’s and resumes the same run', () => {
    let t = 1_000;
    const perf = createPerf({ now: () => t, timeline: null });
    const { run, phase } = running({ perf });
    page('hidden');
    expect(run.posted.at(-1)).toEqual(PAUSE);
    t += 60_000;
    page('visible');
    expect(run.posted.at(-1), 'no resume of its own').toEqual(PAUSE);
    expect(phase(), 'not the Paused panel').toBe('playing');
    const cover = away()!;
    expect(cover.textContent).toBe(AWAY_CUE);
    expect(cover.tagName).toBe('BUTTON');
    expect(cover.closest('.card__screen'), 'over the game, which hears nothing of the tap').not.toBeNull();
    const before = run.posted.length;
    act(() => cover.click());
    expect(run.posted.slice(before)).toEqual([RESUME]);
    expect(away()).toBeNull();
    t += 2_000;
    run.say({ type: 'sap:over', score: 4, seconds: 2 });
    expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'over', secondsPlayed: 2 } });
  });

  it('only after the page was hidden during a run: not in a preview, not while the game still opens, not on a peek', () => {
    const { game, play, set } = mount();
    const it = game();
    it.ready();
    page('hidden');
    page('visible');
    expect(away()).toBeNull();
    play();
    page('hidden');
    page('visible');
    expect(it.posted.at(-1), 'still opening: as before').toEqual(RESUME);
    expect(away()).toBeNull();
    it.drawn();
    set({ paused: true });
    set({ paused: false });
    expect(it.posted.at(-1)).toEqual(RESUME);
    expect(away()).toBeNull();
  });

  it('while it waits the feed is free for a swipe, and leaving, Escape or Skip end the wait: nothing asks twice', () => {
    const onStatus = vi.fn<(status: CardStatus) => void>();
    const entry = { ...ENTRY, handleMode: true };
    const { run, set, card, button, phase } = running({ entry, onStatus });
    expect(onStatus).toHaveBeenLastCalledWith({ phase: 'playing', handleMode: true });
    page('hidden');
    page('visible');
    expect(onStatus).toHaveBeenLastCalledWith({ phase: 'playing', handleMode: false });
    expect(button(HANDLE_LABEL), 'the way on is still there').toBeDefined();
    set({ active: false }); // swiped away, and back within the grace
    set({ active: true });
    expect(away()).toBeNull();
    expect(run.posted.at(-1)).toEqual(RESUME);

    page('hidden');
    page('visible');
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(away()).toBeNull();
    expect(within(card).getByTestId('paused')).toBeDefined();
    act(() => button('Resume').click());
    expect(phase()).toBe('playing');
    expect(away()).toBeNull();
    expect(run.posted.at(-1)).toEqual(RESUME);
  });
});

describe('GameCard in French', () => {
  afterEach(() => vi.resetModules());

  it('says the mood in French to a screen reader', async () => {
    // The card's words are read once, as its file loads: a French phone sets the language first.
    vi.resetModules();
    const i18n = await import('@sap/shared/i18n');
    i18n.setLanguage('fr', FR);
    const { MOOD_PREFIX } = await import('./GameCard');
    expect(MOOD_PREFIX).toBe('Humeur : ');
  });
});
