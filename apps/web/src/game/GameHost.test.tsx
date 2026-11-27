import { createRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_READY_TIMEOUT_MS,
  ENGINE_ALLOW,
  ENGINE_SANDBOX,
  GameHost,
  THIRD_PARTY_SANDBOX,
  buildPageUrl,
  hostPage,
  inlinePlayPageUrl,
  playPageUrl,
  sandboxFor,
  type GameHostHandle,
  type GameHostProps,
  type GameHostState,
} from './GameHost';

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
    // The fix after v2.0 step 25: the feed card's frame names its host (the game draws no over paper there); no other host does.
    expect(new URL(playPageUrl(GAMES, GAME, { hostResult: true })).searchParams.get('host')).toBe('card');
    expect(new URL(playPageUrl(GAMES, GAME)).searchParams.has('host')).toBe(false);
    expect(new URL(hostPage({ gamesOrigin: GAMES, gameUrl: GAME, inline: true, hostResult: true }).src ?? '').searchParams.get('host')).toBe('card');
    expect(new URL(hostPage({ gamesOrigin: GAMES, gameUrl: GAME, inline: true }).src ?? '').searchParams.has('host')).toBe(false);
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

describe('GameHost: a third-party build (step 21)', () => {
  const BUILD = '/builds/pop-parade/';
  const thirdParty = (props: Partial<GameHostProps> = {}) => mount({ source: 'submitted', build: BUILD, ...props });
  const targetsOf = (win: Window) => (win.postMessage as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((call) => call[1]);

  it('picks the page and the sandbox by source in one place: the engine player, or the build on the game origin with scripts alone', () => {
    expect(hostPage({ gamesOrigin: GAMES, gameUrl: GAME })).toEqual({ source: 'engine', src: playPageUrl(GAMES, GAME), sandbox: ENGINE_SANDBOX, opaque: false });
    expect(hostPage({ gamesOrigin: GAMES, gameUrl: GAME, source: 'engine', build: BUILD }).src, 'an engine game ignores a build').toBe(playPageUrl(GAMES, GAME));
    for (const source of ['submitted', 'licensed'] as const) {
      expect(hostPage({ gamesOrigin: GAMES, gameUrl: GAME, source, build: BUILD })).toEqual({ source, src: `${GAMES}${BUILD}`, sandbox: THIRD_PARTY_SANDBOX, opaque: true });
    }
    expect(THIRD_PARTY_SANDBOX.split(' '), 'never allow-same-origin').toEqual(['allow-scripts']);
    expect(sandboxFor(undefined)).toBe(ENGINE_SANDBOX);
    expect(sandboxFor('licensed')).toBe(THIRD_PARTY_SANDBOX);
  });

  it('frames a build only on the game origin: another site, a protocol-relative URL or the engine player are refused', () => {
    expect(buildPageUrl(`${GAMES}/anything`, '/builds/x/index.html?v=2')).toBe(`${GAMES}/builds/x/index.html?v=2`);
    for (const bad of ['https://evil.test/x/', '//evil.test/x/', 'builds/x/', '/play/?game=x', '', undefined]) expect(buildPageUrl(GAMES, bad), String(bad)).toBeNull();
    const refused = hostPage({ gamesOrigin: GAMES, gameUrl: GAME, source: 'licensed', build: 'https://evil.test/' });
    expect(refused).toMatchObject({ src: null, sandbox: THIRD_PARTY_SANDBOX, problem: expect.stringMatching(/game origin/) });
  });

  it('renders one iframe on the build page with sandbox="allow-scripts", the same allow list and no referrer', () => {
    const { iframe, host } = thirdParty();
    expect(iframe.getAttribute('src')).toBe(`${GAMES}${BUILD}`);
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe.getAttribute('allow')).toBe(ENGINE_ALLOW);
    expect(iframe.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(iframe.getAttribute('tabindex')).toBe('-1');
    expect(host.getAttribute('data-source')).toBe('submitted');
    expect(hostPage({ gamesOrigin: GAMES, gameUrl: GAME, source: 'submitted', build: BUILD, debug: true }).src, 'the build’s URL is its own: no player flags').toBe(`${GAMES}${BUILD}`);
  });

  it('accepts the opaque origin "null" from its own frame’s window only, and answers that window with "*"', () => {
    const onScore = vi.fn();
    const { fromGame, posted, state, win } = thirdParty({ onScore });
    fromGame({ type: 'sap:ready' }, 'null', window); // a sandboxed document elsewhere on the page
    fromGame({ type: 'sap:ready' }, 'null', null); // no sender at all
    fromGame({ type: 'sap:ready' }, GAMES); // an opaque frame never posts with the game origin
    fromGame({ type: 'sap:ready' }, 'http://evil.test');
    expect(state()).toBe('loading');
    expect(posted).toEqual([]);

    fromGame({ type: 'sap:ready', needsVerticalInput: false }, 'null');
    expect(state()).toBe('playing');
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    fromGame({ type: 'sap:score', score: 4 }, 'null');
    fromGame({ type: 'sap:score', score: 99 }, 'null', window);
    expect(onScore.mock.calls).toEqual([[4]]);
    expect(targetsOf(win), 'an opaque origin cannot be named: "*", to this frame’s window only').toEqual(['*']);
  });

  it('plays a build through the same states and callbacks as an engine game', () => {
    const onOver = vi.fn();
    const onEvent = vi.fn();
    const { fromGame, posted, state, states, rerender, onStateChange } = thirdParty({ mode: 'hold', onOver, onEvent });
    fromGame({ type: 'sap:ready' }, 'null');
    expect(posted, 'held: no mode yet').toEqual([]);
    rerender(<GameHost gameUrl={GAME} source="submitted" build={BUILD} gamesOrigin={GAMES} title={TITLE} mode="play" onOver={onOver} onEvent={onEvent} onStateChange={onStateChange} />);
    fromGame({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } }, 'null');
    fromGame({ type: 'sap:over', score: 3, seconds: 4.2 }, 'null');
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
    expect(onEvent).toHaveBeenCalledWith('first-frame', { mode: 'play' });
    expect(onOver).toHaveBeenCalledWith({ score: 3, seconds: 4.2 });
    expect(state()).toBe('over');
    expect(states).toEqual(['ready', 'playing', 'over']);
  });

  it('keeps an engine frame deaf to "null", even from its own window', () => {
    const { fromGame, posted, state } = mount();
    fromGame({ type: 'sap:ready' }, 'null');
    expect(state()).toBe('loading');
    expect(posted).toEqual([]);
  });

  it('shows the error state and frames nothing when a build is not on the game origin', () => {
    const onError = vi.fn();
    render(<GameHost gameUrl={GAME} source="licensed" build="https://evil.test/game/" gamesOrigin={GAMES} title={TITLE} onError={onError} />);
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
    expect(screen.getByTestId('game-host').getAttribute('data-state')).toBe('error');
    expect(onError).toHaveBeenCalledWith({ kind: 'load-error', message: expect.stringMatching(/no build on the game origin/), data: { source: 'licensed', build: 'https://evil.test/game/' } });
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
    expect(onReady).toHaveBeenCalledWith({ needsVerticalInput: false, rewards: [] });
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

  it('step 32: sound off goes out right after ready and before the first mode; unmuted, nothing is sent', () => {
    const quiet = mount({ mode: 'play', muted: true });
    quiet.ready();
    expect(quiet.posted).toEqual([{ type: 'sap:sound', on: false }, { type: 'sap:mode', mode: 'play' }]);
    quiet.unmount();
    const loud = mount({ mode: 'play' });
    loud.ready();
    expect(loud.posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
  });

  it('step 32: the Sound setting reaches a running game at once, each change once', () => {
    const { ready, posted, rerender, state } = mount({ mode: 'play' });
    const at = (muted: boolean) => rerender(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} mode="play" muted={muted} />);
    at(true);
    expect(posted, 'not ready yet: told on ready').toEqual([]);
    ready();
    expect(posted).toEqual([{ type: 'sap:sound', on: false }, { type: 'sap:mode', mode: 'play' }]);
    expect(state()).toBe('playing');
    at(false);
    expect(posted.at(-1)).toEqual({ type: 'sap:sound', on: true });
    at(false);
    at(true);
    expect(posted.slice(2)).toEqual([{ type: 'sap:sound', on: true }, { type: 'sap:sound', on: false }]);
    expect(state(), 'the run goes on').toBe('playing');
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

  it('step 34, the ad hook: passes the declared rewards and an over’s own, and grants one only at a game over in play mode', () => {
    const ref = createRef<GameHostHandle>();
    const onReady = vi.fn();
    const onOver = vi.fn();
    const { posted, state, fromGame } = mount({ ref, mode: 'play', onReady, onOver });
    expect(ref.current?.reward('continue'), 'not ready').toBe(false);
    fromGame({ type: 'sap:ready', needsVerticalInput: false, rewards: ['continue', 'a-future-one'] });
    expect(onReady).toHaveBeenCalledWith({ needsVerticalInput: false, rewards: ['continue'] });
    let granted: boolean | undefined;
    act(() => void (granted = ref.current?.reward('continue')));
    expect(granted, 'mid-run: nothing to continue').toBe(false);
    fromGame({ type: 'sap:over', score: 4, seconds: 3, rewards: ['continue'] });
    expect(onOver).toHaveBeenLastCalledWith({ score: 4, seconds: 3, rewards: ['continue'] });
    expect(state()).toBe('over');
    act(() => void (granted = ref.current?.reward('continue')));
    expect(granted).toBe(true);
    expect(posted.at(-1)).toEqual({ type: 'sap:reward', reward: 'continue' });
    expect(state()).toBe('playing');
    fromGame({ type: 'sap:over', score: 9, seconds: 6 });
    expect(onOver, 'an over without rewards says nothing about them').toHaveBeenLastCalledWith({ score: 9, seconds: 6 });
  });

  it('never grants a reward to a preview', () => {
    const ref = createRef<GameHostHandle>();
    const { posted, ready, fromGame } = mount({ ref });
    ready();
    fromGame({ type: 'sap:over', score: 1, seconds: 1 });
    act(() => void ref.current?.reward('continue'));
    expect(posted.some((m) => (m as { type?: string }).type === 'sap:reward')).toBe(false);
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

describe('GameHost: the inline route (step 35, a game with no URL)', () => {
  const draft = { id: 'draft-1', template: 'runner', title: 'Mine' };
  const wanted = { type: 'sap:event', name: 'game-wanted' };
  const gamesSent = (posted: unknown[]) => posted.filter((m) => (m as { type?: string }).type === 'sap:game');

  it('frames the inline player page with the engine sandbox and hands the game over when the page asks and when it loads', () => {
    const { iframe, host, posted, fromGame } = mount({ game: draft });
    expect(iframe.getAttribute('src')).toBe(inlinePlayPageUrl(GAMES));
    expect(inlinePlayPageUrl(GAMES, { debug: true })).toBe(`${GAMES}/play/?game=inline&debug=1`);
    expect(iframe.getAttribute('sandbox')).toBe(ENGINE_SANDBOX);
    expect(host.getAttribute('data-inline')).toBe('true');
    expect(hostPage({ gamesOrigin: GAMES, gameUrl: GAME, inline: true })).toMatchObject({ src: `${GAMES}/play/?game=inline`, sandbox: ENGINE_SANDBOX, opaque: false, inline: true });
    fromGame(wanted);
    expect(gamesSent(posted)).toEqual([{ type: 'sap:game', game: draft }]);
    // The frame's own page loaded (cross-origin: no document to read): the page listens now.
    Object.defineProperty(iframe, 'contentDocument', { value: null, configurable: true });
    act(() => void iframe.dispatchEvent(new Event('load')));
    expect(gamesSent(posted)).toHaveLength(2);
  });

  it('answers an ask only from the game origin and its own frame, and sends nothing before the frame’s page has spoken', () => {
    const { posted, fromGame, rerender } = mount({ game: draft });
    rerender(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} game={{ ...draft, title: 'Changed early' }} />);
    fromGame(wanted, 'http://evil.test');
    fromGame(wanted, GAMES, window);
    expect(gamesSent(posted)).toEqual([]);
  });

  it('sends a changed game to the same frame (the live preview); the ready that follows gets the mode again', () => {
    const { iframe, posted, fromGame, ready, rerender, state } = mount({ game: draft, mode: 'preview' });
    fromGame(wanted);
    ready();
    expect(posted).toContainEqual({ type: 'sap:mode', mode: 'preview' });
    const next = { ...draft, title: 'Mine, faster' };
    rerender(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} game={next} mode="preview" />);
    expect(screen.getByTitle(TITLE)).toBe(iframe);
    expect(gamesSent(posted).at(-1)).toEqual({ type: 'sap:game', game: next });
    // The same object again sends nothing.
    rerender(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} game={next} mode="preview" />);
    expect(gamesSent(posted)).toHaveLength(2);
    const modes = () => posted.filter((m) => (m as { type?: string }).type === 'sap:mode').length;
    const before = modes();
    ready();
    expect(modes()).toBe(before + 1);
    expect(state()).toBe('playing');
  });

  it('shows a game the frame refuses as an error, and recovers with the next good one', () => {
    const onError = vi.fn();
    const { fromGame, ready, state } = mount({ game: draft, onError });
    fromGame(wanted);
    fromGame({ type: 'sap:event', name: 'load-error', data: { url: 'inline', issues: [{ path: 'params.speed', message: 'too fast' }] } });
    expect(state()).toBe('error');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ kind: 'load-error' }));
    ready();
    expect(state()).toBe('playing');
  });
});

describe('GameHost: the creator’s own pictures (step 36) go with an inline game', () => {
  const PATH = 'photo:p-abcdefghij';
  const PICTURE = 'data:image/png;base64,iVBORw0KGgoAAAAAAAAAAAAAAAAAAAAA';
  const draft = { id: 'draft-1', template: 'runner', title: 'Mine', assets: { runner: PATH, obstacle: '/library/runner/obstacle/neon.svg' } };
  const wanted = { type: 'sap:event', name: 'game-wanted' };
  const gamesSent = (posted: unknown[]) => posted.filter((m) => (m as { type?: string }).type === 'sap:game');

  it('sends the pictures it was given with the game, only those the game names', () => {
    const { posted, fromGame } = mount({ game: draft, photos: { [PATH]: PICTURE, 'photo:p-unusedxxxx': PICTURE }, loadPhotos: vi.fn() });
    fromGame(wanted);
    expect(gamesSent(posted)).toEqual([{ type: 'sap:game', game: draft, photos: { [PATH]: PICTURE } }]);
  });

  it('reads a picture it was not given from the device first, then sends the game with it', async () => {
    let answer: (found: Record<string, string>) => void = () => undefined;
    const loadPhotos = vi.fn(() => new Promise<Record<string, string>>((resolve) => (answer = resolve)));
    const { posted, fromGame } = mount({ game: draft, loadPhotos });
    fromGame(wanted);
    expect(loadPhotos).toHaveBeenCalledWith([PATH]);
    expect(gamesSent(posted), 'the game waits for its picture').toEqual([]);
    await act(async () => answer({ [PATH]: PICTURE }));
    expect(gamesSent(posted)).toEqual([{ type: 'sap:game', game: draft, photos: { [PATH]: PICTURE } }]);
  });

  it('a picture the device does not have: the game goes without it (the frame refuses it: the error state)', async () => {
    const loadPhotos = vi.fn(async () => ({}));
    const { posted, fromGame } = mount({ game: draft, loadPhotos });
    fromGame(wanted);
    await act(async () => {});
    expect(gamesSent(posted)).toEqual([{ type: 'sap:game', game: draft }]);
  });

  it('a game without pictures reads nothing and sends no pictures', () => {
    const loadPhotos = vi.fn();
    const plain = { id: 'draft-2', template: 'runner', assets: { runner: '/library/runner/runner/neon.svg' } };
    const { posted, fromGame } = mount({ game: plain, loadPhotos });
    fromGame(wanted);
    expect(loadPhotos).not.toHaveBeenCalled();
    expect(gamesSent(posted)).toEqual([{ type: 'sap:game', game: plain }]);
  });
});

describe('GameHost: the editor’s scrubbing preview (v1.2 step 4, sap:seek)', () => {
  it('starts the run at the seek instead of from 0, again on every new seek, once per change; null starts it from 0', () => {
    const first = { seconds: 12.5 };
    const { ready, posted, rerender, onStateChange } = mount({ seek: first });
    ready();
    expect(posted).toEqual([{ type: 'sap:seek', seconds: 12.5, mode: 'preview' }]);
    rerender(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} onStateChange={onStateChange} seek={first} />);
    expect(posted).toHaveLength(1);
    rerender(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} onStateChange={onStateChange} seek={{ seconds: 4 }} />);
    expect(posted.at(-1)).toEqual({ type: 'sap:seek', seconds: 4, mode: 'preview' });
    // Play from here: the mode and the seek change together and go out as one seek in play.
    rerender(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} onStateChange={onStateChange} mode="play" seek={{ seconds: 4 }} />);
    expect(posted.slice(2)).toEqual([{ type: 'sap:seek', seconds: 4, mode: 'play' }]);
    rerender(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} onStateChange={onStateChange} mode="play" seek={null} />);
    expect(posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    expect(posted).toHaveLength(4);
  });

  it('sends no seek to a third-party build', () => {
    const { fromGame, posted } = mount({ source: 'submitted', build: '/builds/pop-parade/', seek: { seconds: 5 } });
    fromGame({ type: 'sap:ready' }, 'null');
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
  });
});

describe('v1.2 step 5: the editor’s tap to edit and Edit-mode pace', () => {
  it('asks the frame what is at a point (sap:hit) and resolves with its answer; another id is not it', async () => {
    const ref = createRef<GameHostHandle>();
    const { posted, fromGame, ready } = mount({ ref });
    ready();
    const asked = ref.current?.hitTest(40.5, 120);
    const hit = posted.find((m) => (m as { type?: string }).type === 'sap:hit') as { x: number; y: number; id: number };
    expect(hit).toMatchObject({ type: 'sap:hit', x: 40.5, y: 120 });
    fromGame({ type: 'sap:event', name: 'hit', data: { id: hit.id + 1, target: { kind: 'slot', id: 'goal' } } });
    fromGame({ type: 'sap:event', name: 'hit', data: { id: hit.id, target: { kind: 'slot', id: 'runner' }, box: { x: 30, y: 100, w: 46, h: 46 } } });
    await expect(asked).resolves.toEqual({ id: hit.id, target: { kind: 'slot', id: 'runner' }, box: { x: 30, y: 100, w: 46, h: 46 } });
  });

  it('asks the frame for every drawn part (sap:parts, v2.0 step 2) and resolves with the list; null before ready', async () => {
    const ref = createRef<GameHostHandle>();
    const { posted, fromGame, ready } = mount({ ref });
    await expect(ref.current?.listParts()).resolves.toBeNull();
    ready();
    const asked = ref.current?.listParts();
    const sent = posted.find((m) => (m as { type?: string }).type === 'sap:parts') as { id: number };
    expect(sent).toMatchObject({ type: 'sap:parts' });
    const parts = [
      { target: { kind: 'part', id: 'sky' }, box: { x: 0, y: 0, w: 360, h: 640 } },
      { target: { kind: 'slot', id: 'runner' }, box: { x: 30, y: 100, w: 46, h: 46 } },
    ];
    fromGame({ type: 'sap:event', name: 'parts', data: { id: sent.id + 1, parts: [] } });
    fromGame({ type: 'sap:event', name: 'parts', data: { id: sent.id, parts } });
    await expect(asked).resolves.toEqual(parts);
  });

  it('resolves null without an answer in time, and at once before the frame is ready', async () => {
    vi.useFakeTimers();
    const ref = createRef<GameHostHandle>();
    const { posted, ready } = mount({ ref });
    await expect(ref.current?.hitTest(1, 1)).resolves.toBeNull();
    expect(posted.some((m) => (m as { type?: string }).type === 'sap:hit')).toBe(false);
    ready();
    const asked = ref.current?.hitTest(1, 1);
    vi.advanceTimersByTime(1600);
    await expect(asked).resolves.toBeNull();
  });

  it('sends a pace other than 1 after sap:ready and before the mode, and each change after', () => {
    const { posted, ready, rerender } = mount({ pace: 0.4 });
    ready();
    const types = posted.map((m) => (m as { type: string }).type);
    expect(types.indexOf('sap:pace')).toBeGreaterThanOrEqual(0);
    expect(types.indexOf('sap:pace')).toBeLessThan(types.indexOf('sap:mode'));
    expect(posted).toContainEqual({ type: 'sap:pace', rate: 0.4 });
    rerender(<GameHost gameUrl={GAME} gamesOrigin={GAMES} title={TITLE} pace={1} />);
    expect(posted.at(-1)).toEqual({ type: 'sap:pace', rate: 1 });
  });

  it('sends no pace at all for the default (every feed card)', () => {
    const { posted, ready } = mount();
    ready();
    expect(posted.some((m) => (m as { type?: string }).type === 'sap:pace')).toBe(false);
  });
});
