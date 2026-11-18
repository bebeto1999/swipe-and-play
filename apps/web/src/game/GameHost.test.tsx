import { createRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_READY_TIMEOUT_MS, ENGINE_ALLOW, ENGINE_SANDBOX, GameHost, playPageUrl, type GameHostHandle, type GameHostProps, type GameHostState } from './GameHost';

// GameHost in jsdom: the iframe never loads (jsdom fetches nothing), so the game side is played by
// dispatching MessageEvents on the window with the iframe's own window as `source`, and what the
// host sends is read from a spy on that window's postMessage. The protocol is the bridge's.

const GAMES = 'http://games.test';
const GAME = 'http://feed.test/catalog/dune-dash.json';
const TITLE = 'Dune Dash';

function mount(props: Partial<GameHostProps> = {}) {
  const states: GameHostState[] = [];
  const onStateChange = vi.fn((s: GameHostState) => void states.push(s));
  const utils = render(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} onStateChange={onStateChange} {...props} />);
  const host = screen.getByTestId('game-host');
  const iframe = screen.getByTitle(TITLE) as HTMLIFrameElement;
  const win = iframe.contentWindow;
  if (!win) throw new Error('jsdom gave the iframe no window');
  const posted: unknown[] = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
  const fromGame = (data: unknown, origin = GAMES, source: unknown = win) => {
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data, origin, source: source as Window }));
    });
  };
  const ready = () => fromGame({ type: 'sap:ready', needsVerticalInput: false });
  const state = () => host.getAttribute('data-state');
  return { ...utils, host, iframe, win, posted, fromGame, ready, state, states, onStateChange };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('playPageUrl', () => {
  it('points at the game origin’s player with the game JSON as an absolute URL', () => {
    expect(playPageUrl(GAMES, GAME)).toBe(`${GAMES}/play/?game=${encodeURIComponent(GAME)}`);
    expect(playPageUrl(GAMES, '/catalog/x.json')).toBe(`${GAMES}/play/?game=${encodeURIComponent(new URL('/catalog/x.json', window.location.href).toString())}`);
    expect(playPageUrl(GAMES, GAME, { debug: true })).toContain('&debug=1');
  });
});

describe('GameHost: the sandboxed frame', () => {
  it('renders one cross-origin iframe with a strict sandbox, sensors only, no referrer, eager by default', () => {
    const { iframe, state } = mount();
    expect(iframe.getAttribute('src')).toBe(playPageUrl(GAMES, GAME));
    expect(iframe.getAttribute('sandbox')).toBe(ENGINE_SANDBOX);
    expect(ENGINE_SANDBOX.split(' ').sort()).toEqual(['allow-same-origin', 'allow-scripts']);
    expect(iframe.getAttribute('allow')).toBe(ENGINE_ALLOW);
    expect(ENGINE_ALLOW).not.toMatch(/camera|microphone|payment|fullscreen|geolocation/);
    // Step 19: the Play tap is on the feed, so the feed delegates its permission to start the game's sound.
    expect(ENGINE_ALLOW.split('; ')).toEqual(['accelerometer', 'gyroscope', 'autoplay']);
    expect(iframe.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(iframe.getAttribute('loading')).toBe('eager');
    expect(iframe.getAttribute('tabindex')).toBe('-1');
    expect(state()).toBe('loading');
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
  });

  it('can be lazy and carry the debug flag', () => {
    const { iframe } = mount({ loading: 'lazy', debug: true });
    expect(iframe.getAttribute('loading')).toBe('lazy');
    expect(iframe.getAttribute('src')).toContain('debug=1');
  });
});

describe('GameHost: the handshake', () => {
  it('waits for sap:ready, then sends the mode (preview by default) and is playing', () => {
    const onReady = vi.fn();
    const { posted, ready, state, states } = mount({ onReady });
    expect(posted).toEqual([]);
    ready();
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(states).toEqual(['ready', 'playing']);
    expect(state()).toBe('playing');
    expect(onReady).toHaveBeenCalledWith({ needsVerticalInput: false });
  });

  it('sends play when asked to play, on ready and on a later change', () => {
    const first = mount({ mode: 'play' });
    first.ready();
    expect(first.posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
    first.unmount();

    const second = mount({ mode: 'preview' });
    second.ready();
    second.rerender(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} mode="play" />);
    expect(second.posted).toEqual([
      { type: 'sap:mode', mode: 'preview' },
      { type: 'sap:mode', mode: 'play' },
    ]);
    expect(second.state()).toBe('playing');
  });

  it('ignores messages from another origin, another window or outside the protocol', () => {
    const { fromGame, posted, state } = mount();
    fromGame({ type: 'sap:ready' }, 'http://evil.test');
    fromGame({ type: 'sap:ready' }, GAMES, window);
    fromGame({ type: 'ad:ready' });
    expect(state()).toBe('loading');
    expect(posted).toEqual([]);
  });

  it('turns the ready timeout into an error, and a late ready still recovers', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const onError = vi.fn();
    const { ready, state, states } = mount({ readyTimeoutMs: 1_000, onError });
    act(() => void vi.advanceTimersByTime(999));
    expect(state()).toBe('loading');
    act(() => void vi.advanceTimersByTime(1));
    expect(state()).toBe('error');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ kind: 'ready-timeout' }));
    ready();
    expect(states).toEqual(['error', 'ready', 'playing']);
    expect(DEFAULT_READY_TIMEOUT_MS).toBeGreaterThanOrEqual(5_000);
  });

  it('starts a lazy frame’s clock at its first cross-origin load, not at mount', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const onError = vi.fn();
    const { iframe, state } = mount({ loading: 'lazy', readyTimeoutMs: 1_000, onError });
    act(() => void vi.advanceTimersByTime(5_000));
    expect(state()).toBe('loading');
    expect(onError).not.toHaveBeenCalled();
    Object.defineProperty(iframe, 'contentDocument', { value: null, configurable: true });
    act(() => void iframe.dispatchEvent(new Event('load')));
    act(() => void vi.advanceTimersByTime(1_000));
    expect(state()).toBe('error');
  });
});

describe('GameHost: while the game runs', () => {
  it('forwards pause and resume from the paused prop, only in the states where they mean something', () => {
    const { ready, posted, state, rerender, fromGame } = mount();
    const at = (paused: boolean) => rerender(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} paused={paused} />);
    at(true);
    expect(posted).toEqual([]); // not ready yet: nothing to pause
    ready();
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }, { type: 'sap:pause' }]);
    expect(state()).toBe('paused');
    at(false);
    expect(posted.at(-1)).toEqual({ type: 'sap:resume' });
    expect(state()).toBe('playing');
    fromGame({ type: 'sap:over', score: 3, seconds: 4.5 });
    at(true);
    expect(posted.at(-1)).toEqual({ type: 'sap:resume' }); // over: no pause sent
    expect(state()).toBe('over');
  });

  it('surfaces score, over and events through the callbacks', () => {
    const onScore = vi.fn();
    const onOver = vi.fn();
    const onEvent = vi.fn();
    const { ready, fromGame, state } = mount({ mode: 'play', onScore, onOver, onEvent });
    ready();
    fromGame({ type: 'sap:score', score: 12 });
    fromGame({ type: 'sap:event', name: 'coin', data: { n: 3 } });
    fromGame({ type: 'sap:over', score: 40, seconds: 9.5 });
    expect(onScore).toHaveBeenCalledWith(12);
    expect(onEvent).toHaveBeenCalledWith('coin', { n: 3 });
    expect(onOver).toHaveBeenCalledWith({ score: 40, seconds: 9.5 });
    expect(state()).toBe('over');
  });

  it('reports a load-error event as the error state', () => {
    const onError = vi.fn();
    const { fromGame, state } = mount({ onError });
    const data = { url: GAME, issues: [{ path: 'params.speed', message: 'too fast' }] };
    fromGame({ type: 'sap:event', name: 'load-error', data });
    expect(state()).toBe('error');
    expect(onError).toHaveBeenCalledWith({ kind: 'load-error', message: expect.any(String), data });
  });

  it('pauses while the tab is hidden and resumes what it paused', () => {
    const { ready, posted, state } = mount();
    ready();
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(posted.at(-1)).toEqual({ type: 'sap:pause' });
    expect(state()).toBe('paused');
    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(posted.at(-1)).toEqual({ type: 'sap:resume' });
    expect(state()).toBe('playing');
  });

  it('restarts, pauses and resumes through the handle', () => {
    const ref = createRef<GameHostHandle>();
    const { ready, posted, state, fromGame } = mount({ ref, mode: 'play' });
    expect(ref.current?.state).toBe('loading');
    act(() => ref.current?.restart()); // not ready: nothing sent
    expect(posted).toEqual([]);
    ready();
    fromGame({ type: 'sap:over', score: 1, seconds: 2 });
    act(() => ref.current?.restart());
    expect(posted.at(-1)).toEqual({ type: 'sap:restart' });
    expect(state()).toBe('playing');
    act(() => ref.current?.pause());
    expect(state()).toBe('paused');
    act(() => ref.current?.resume());
    expect(ref.current?.state).toBe('playing');
  });
});

describe('GameHost: held (the warm next card)', () => {
  const held = (mode: 'hold' | 'preview' | 'play', extra: Partial<GameHostProps> = {}) => <GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} mode={mode} {...extra} />;

  it('loads the frame and completes the handshake but sends no mode; activation sends preview once, on the same frame', () => {
    const onReady = vi.fn();
    const { host, iframe, posted, ready, state, states, rerender } = mount({ mode: 'hold', onReady });
    expect(iframe.getAttribute('loading')).toBe('eager');
    expect(host.getAttribute('data-held')).toBe('true');
    ready();
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(posted, 'nothing goes out while held').toEqual([]);
    expect(state()).toBe('ready');
    expect(states).toEqual(['ready']);

    rerender(held('preview'));
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(state()).toBe('playing');
    expect(host.getAttribute('data-held')).toBeNull();
    expect(document.querySelector('iframe'), 'the same frame, not a reload').toBe(iframe);
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    rerender(held('preview'));
    expect(posted, 'preview is sent once').toHaveLength(1);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('keeps a mode wished before ready: hold then preview while loading sends preview on ready', () => {
    const { posted, ready, state, rerender } = mount({ mode: 'hold' });
    rerender(held('preview'));
    expect(posted).toEqual([]);
    ready();
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(state()).toBe('playing');
  });

  it('pauses a running game when told to hold, and the handle, the paused prop and visibility leave a held frame alone', () => {
    const ref = createRef<GameHostHandle>();
    const { posted, ready, state, rerender } = mount({ mode: 'preview', ref });
    ready();
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    rerender(held('hold', { ref }));
    expect(posted.at(-1)).toEqual({ type: 'sap:pause' });
    expect(state()).toBe('paused');
    const before = posted.length;
    act(() => ref.current?.restart());
    act(() => ref.current?.resume());
    rerender(held('hold', { ref, paused: true }));
    rerender(held('hold', { ref, paused: false }));
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(posted.slice(before), 'nothing more while held').toEqual([]);
    expect(state()).toBe('paused');
    rerender(held('preview', { ref }));
    expect(posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'preview' });
    expect(state()).toBe('playing');
  });
});

describe('GameHost: kill on exit', () => {
  it('drops the frame, the bridge, the listeners and the timer on unmount', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const onError = vi.fn();
    const onScore = vi.fn();
    const removed = vi.spyOn(window, 'removeEventListener');
    const { ready, unmount, win, host } = mount({ readyTimeoutMs: 1_000, onError, onScore, mode: 'play' });
    ready();
    unmount();
    expect(document.contains(host)).toBe(false);
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
    expect(removed.mock.calls.some(([type]) => type === 'message')).toBe(true);
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:score', score: 7 }, origin: GAMES, source: win }));
    });
    expect(onScore).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(5_000));
    expect(onError).not.toHaveBeenCalled();
  });

  it('cancels the ready timer when unmounted before the game answers', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const onError = vi.fn();
    const { unmount } = mount({ readyTimeoutMs: 1_000, onError });
    unmount();
    act(() => void vi.advanceTimersByTime(5_000));
    expect(onError).not.toHaveBeenCalled();
  });
});
