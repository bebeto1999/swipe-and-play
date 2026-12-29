import { createRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_READY_TIMEOUT_MS,
  LOADED_READY_MS,
  GAME_ALLOW,
  GameHost,
  THIRD_PARTY_SANDBOX,
  buildPageUrl,
  hostPage,
  type GameHostHandle,
  type GameHostProps,
  type GameHostState,
} from './GameHost';

// GameHost in jsdom: the iframe never loads (jsdom fetches nothing), so the game side is played by
// dispatching MessageEvents on the window with the iframe's own window as `source` and the opaque
// origin `'null'` (every frame is sandboxed with `allow-scripts` alone), and what the host sends is
// read from a spy on that window's postMessage. The protocol is the bridge's.

const GAMES = 'http://games.test';
const BUILD = '/builds/pop-parade/';
const TITLE = 'Pop Parade';
const OPAQUE = 'null';

function mount(props: Partial<GameHostProps> = {}) {
  const states: GameHostState[] = [];
  const onStateChange = vi.fn((s: GameHostState) => void states.push(s));
  const utils = render(<GameHost source="submitted" build={BUILD} gamesOrigin={GAMES} title={TITLE} onStateChange={onStateChange} {...props} />);
  const host = screen.getByTestId('game-host');
  const iframe = screen.getByTitle(TITLE) as HTMLIFrameElement;
  const win = iframe.contentWindow;
  if (!win) throw new Error('jsdom gave the iframe no window');
  const posted: unknown[] = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
  const fromGame = (data: unknown, origin = OPAQUE, source: unknown = win) => {
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data, origin, source: source as Window }));
    });
  };
  const ready = () => fromGame({ type: 'sap:ready', needsVerticalInput: false });
  const state = () => host.getAttribute('data-state');
  return { ...utils, host, iframe, win, posted, fromGame, ready, state, states, onStateChange };
}

/** The same game re-rendered with other props (what a card does on a mode, pause or sound change). */
const again = (props: Partial<GameHostProps> = {}) => <GameHost source="submitted" build={BUILD} gamesOrigin={GAMES} title={TITLE} {...props} />;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('GameHost: the sandboxed frame', () => {
  it('renders one cross-origin iframe on the build page with sandbox="allow-scripts", sensors only, no referrer, eager by default', () => {
    const { iframe, host, state } = mount();
    expect(iframe.getAttribute('src')).toBe(`${GAMES}${BUILD}`);
    expect(iframe.getAttribute('sandbox')).toBe(THIRD_PARTY_SANDBOX);
    expect(THIRD_PARTY_SANDBOX.split(' '), 'never allow-same-origin').toEqual(['allow-scripts']);
    expect(iframe.getAttribute('allow')).toBe(GAME_ALLOW);
    expect(GAME_ALLOW).not.toMatch(/camera|microphone|payment|fullscreen|geolocation/);
    // Step 19: the Play tap is on the feed, so the feed delegates its permission to start the game's sound.
    expect(GAME_ALLOW.split('; ')).toEqual(['accelerometer', 'gyroscope', 'autoplay']);
    expect(iframe.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(iframe.getAttribute('loading')).toBe('eager');
    expect(iframe.getAttribute('tabindex')).toBe('-1');
    expect(host.getAttribute('data-source')).toBe('submitted');
    expect(state()).toBe('loading');
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
  });

  it('can be lazy', () => {
    const { iframe } = mount({ loading: 'lazy' });
    expect(iframe.getAttribute('loading')).toBe('lazy');
  });

  it('frames every source the same way, one place: the build on the game origin with scripts alone', () => {
    for (const source of ['submitted', 'licensed'] as const) {
      expect(hostPage({ gamesOrigin: GAMES, source, build: BUILD })).toEqual({ source, src: `${GAMES}${BUILD}`, sandbox: THIRD_PARTY_SANDBOX });
    }
    expect(hostPage({ gamesOrigin: GAMES, source: 'submitted', build: '/u/u-abcdefghijkl/' }).src, 'a studio game the review published').toBe(`${GAMES}/u/u-abcdefghijkl/?p=2`);
  });

  it('never falls back to allow-same-origin: an entry without a known source is framed as a build, or not at all', () => {
    // The old engine's source and no source at all: the same page and sandbox as a submitted build.
    expect(hostPage({ gamesOrigin: GAMES, build: BUILD })).toEqual({ source: undefined, src: `${GAMES}${BUILD}`, sandbox: THIRD_PARTY_SANDBOX });
    expect(hostPage({ gamesOrigin: GAMES, source: 'engine', build: BUILD })).toEqual({ source: 'engine', src: `${GAMES}${BUILD}`, sandbox: THIRD_PARTY_SANDBOX });
    // Without a build there is nothing to frame (the old `/play/` player page is gone).
    for (const source of [undefined, 'engine', 'submitted'] as const) {
      expect(hostPage({ gamesOrigin: GAMES, source })).toMatchObject({ src: null, sandbox: THIRD_PARTY_SANDBOX, problem: expect.stringMatching(/no build on the game origin/) });
    }
    const { iframe, host } = mount({ source: undefined });
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
    expect(host.hasAttribute('data-source')).toBe(false);
    expect(document.querySelectorAll('iframe[sandbox*="allow-same-origin"]')).toHaveLength(0);
  });

  it('frames a build only on the game origin: another site, a protocol-relative URL or the old player page are refused', () => {
    expect(buildPageUrl(`${GAMES}/anything`, '/builds/x/index.html?v=2')).toBe(`${GAMES}/builds/x/index.html?v=2`);
    for (const bad of ['https://evil.test/x/', '//evil.test/x/', 'builds/x/', '/play/?game=x', '', undefined]) expect(buildPageUrl(GAMES, bad), String(bad)).toBeNull();
    const refused = hostPage({ gamesOrigin: GAMES, source: 'licensed', build: 'https://evil.test/' });
    expect(refused).toMatchObject({ src: null, sandbox: THIRD_PARTY_SANDBOX, problem: expect.stringMatching(/game origin/) });
  });

  it('shows the error state and frames nothing when a build is not on the game origin', () => {
    const onError = vi.fn();
    render(<GameHost source="licensed" build="https://evil.test/game/" gamesOrigin={GAMES} title={TITLE} onError={onError} />);
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
    expect(screen.getByTestId('game-host').getAttribute('data-state')).toBe('error');
    expect(onError).toHaveBeenCalledWith({ kind: 'load-error', message: expect.stringMatching(/no build on the game origin/), data: { source: 'licensed', build: 'https://evil.test/game/' } });
  });

  it('shows the error state for an entry with no build at all', () => {
    const onError = vi.fn();
    render(<GameHost gamesOrigin={GAMES} title={TITLE} onError={onError} />);
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
    expect(screen.getByTestId('game-host').getAttribute('data-state')).toBe('error');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ kind: 'load-error', data: { source: undefined, build: undefined } }));
  });
});

describe('GameHost: the opaque bridge', () => {
  const targetsOf = (win: Window) => (win.postMessage as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((call) => call[1]);

  it('accepts the opaque origin "null" from its own frame’s window only, and answers that window with "*"', () => {
    const onScore = vi.fn();
    const { fromGame, posted, state, win } = mount({ onScore });
    fromGame({ type: 'sap:ready' }, OPAQUE, window); // a sandboxed document elsewhere on the page
    fromGame({ type: 'sap:ready' }, OPAQUE, null); // no sender at all
    fromGame({ type: 'sap:ready' }, GAMES); // an opaque frame never posts with the game origin
    fromGame({ type: 'sap:ready' }, 'http://evil.test');
    fromGame({ type: 'ad:ready' }); // outside the protocol
    expect(state()).toBe('loading');
    expect(posted).toEqual([]);

    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    expect(state()).toBe('playing');
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    fromGame({ type: 'sap:score', score: 4 });
    fromGame({ type: 'sap:score', score: 99 }, OPAQUE, window);
    expect(onScore.mock.calls).toEqual([[4]]);
    expect(targetsOf(win), 'an opaque origin cannot be named: "*", to this frame’s window only').toEqual(['*']);
  });

  it('plays a held build through the states and callbacks', () => {
    const onOver = vi.fn();
    const onEvent = vi.fn();
    const { fromGame, posted, state, states, rerender, onStateChange } = mount({ mode: 'hold', onOver, onEvent });
    fromGame({ type: 'sap:ready' });
    expect(posted, 'held: no mode yet').toEqual([]);
    rerender(again({ mode: 'play', onOver, onEvent, onStateChange }));
    fromGame({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } });
    fromGame({ type: 'sap:over', score: 3, seconds: 4.2 });
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
    expect(onEvent).toHaveBeenCalledWith('first-frame', { mode: 'play' });
    expect(onOver).toHaveBeenCalledWith({ score: 3, seconds: 4.2 });
    expect(state()).toBe('over');
    expect(states).toEqual(['ready', 'playing', 'over']);
  });

  it('sends none of the old engine’s editor messages (seek, pace, hit, parts, an inline game)', () => {
    const { posted, ready, fromGame } = mount({ mode: 'play' });
    ready();
    fromGame({ type: 'sap:event', name: 'game-wanted' });
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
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
    second.rerender(again({ mode: 'play' }));
    expect(second.posted).toEqual([
      { type: 'sap:mode', mode: 'preview' },
      { type: 'sap:mode', mode: 'play' },
    ]);
    expect(second.state()).toBe('playing');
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

  it('a page that has loaded and stays silent is a game that never came: it fails soon, not after the long wait', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const onError = vi.fn();
    const { iframe, ready, state } = mount({ readyTimeoutMs: 60_000, onError });
    act(() => void vi.advanceTimersByTime(20_000));
    expect(state(), 'still downloading: the long wait').toBe('loading');
    Object.defineProperty(iframe, 'contentDocument', { value: null, configurable: true });
    act(() => void iframe.dispatchEvent(new Event('load')));
    act(() => void vi.advanceTimersByTime(LOADED_READY_MS - 1));
    expect(state()).toBe('loading');
    act(() => void vi.advanceTimersByTime(1));
    expect(state()).toBe('error');
    expect(onError).toHaveBeenCalledTimes(1);
    ready();
    expect(state(), 'a late ready still recovers').toBe('playing');
  });

  it('a page that loads after the game said ready changes nothing', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { iframe, ready, state } = mount({ readyTimeoutMs: 60_000 });
    ready();
    Object.defineProperty(iframe, 'contentDocument', { value: null, configurable: true });
    act(() => void iframe.dispatchEvent(new Event('load')));
    act(() => void vi.advanceTimersByTime(60_000));
    expect(state()).toBe('playing');
  });
});

describe('GameHost: while the game runs', () => {
  it('forwards pause and resume from the paused prop, only in the states where they mean something', () => {
    const { ready, posted, state, rerender, fromGame } = mount();
    const at = (paused: boolean) => rerender(again({ paused }));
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

  it('reports a load-error event as the error state, and a later ready recovers', () => {
    const onError = vi.fn();
    const { fromGame, ready, state } = mount({ onError });
    const data = { url: BUILD, issues: [{ path: 'game.js', message: 'failed' }] };
    fromGame({ type: 'sap:event', name: 'load-error', data });
    expect(state()).toBe('error');
    expect(onError).toHaveBeenCalledWith({ kind: 'load-error', message: expect.any(String), data });
    ready();
    expect(state()).toBe('playing');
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

  it('part 6: keep on goes out right after ready and before the first mode, and follows the setting; off, nothing', () => {
    const keeping = mount({ mode: 'play', keep: true });
    keeping.ready();
    expect(keeping.posted).toEqual([{ type: 'sap:keep', on: true }, { type: 'sap:mode', mode: 'play' }]);
    keeping.rerender(again({ mode: 'play', keep: false }));
    keeping.rerender(again({ mode: 'play', keep: false }));
    expect(keeping.posted.slice(2)).toEqual([{ type: 'sap:keep', on: false }]);
    keeping.unmount();
    const plain = mount({ mode: 'play' });
    plain.ready();
    expect(plain.posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
  });

  it("part 6: takeClip asks the frame and takes only its own frame's answer, a real video under the cap", async () => {
    // An EBML header whose DocType says webm, as a recorder writes it.
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d, 0x42, 0x87, 0x81, 0x02]);
    const ref = createRef<GameHostHandle>();
    const { ready, posted, fromGame } = mount({ mode: 'play', keep: true, ref });
    ready();
    const asked = ref.current!.takeClip();
    const request = posted.at(-1) as { type: string; id: number };
    expect(request).toEqual({ type: 'sap:clip', id: expect.any(Number) });
    // Another window's answer with the same id is not this frame's: dropped by the bridge.
    const clip = new Blob([webm, new Uint8Array(4000)], { type: 'video/webm;codecs=vp8,opus' });
    fromGame({ type: 'sap:clip', id: request.id, clip, ms: 14_000, width: 480, height: 854, sound: true }, OPAQUE, window);
    fromGame({ type: 'sap:clip', id: request.id, clip, ms: 14_000, width: 480, height: 854, sound: true });
    await expect(asked).resolves.toMatchObject({ blob: clip, ms: 14_000, width: 480, height: 854, sound: true });

    // An HTML page that says it is a WebM, a clip too short, a problem: no clip.
    for (const answer of [
      { clip: new Blob([new TextEncoder().encode('<html><body>hello</body></html>')], { type: 'video/webm' }), ms: 12_000 },
      { clip, ms: 900 },
      { problem: 'tainted' },
    ]) {
      const next = ref.current!.takeClip();
      const { id } = posted.at(-1) as { id: number };
      fromGame({ type: 'sap:clip', id, ...answer });
      await expect(next).resolves.toBeNull();
    }
  });

  it('part 6: takeClip without keep asks nothing; an unanswered request lets go after its time', async () => {
    const ref = createRef<GameHostHandle>();
    const off = mount({ mode: 'play', ref });
    off.ready();
    await expect(ref.current!.takeClip()).resolves.toBeNull();
    expect(off.posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
    off.unmount();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const on = mount({ mode: 'play', keep: true, ref });
    on.ready();
    const waiting = ref.current!.takeClip();
    act(() => void vi.advanceTimersByTime(3_000));
    await expect(waiting).resolves.toBeNull();
  });

  it('step 32: the Sound setting reaches a running game at once, each change once', () => {
    const { ready, posted, rerender, state } = mount({ mode: 'play' });
    const at = (muted: boolean) => rerender(again({ mode: 'play', muted }));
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
  const held = (mode: 'hold' | 'preview' | 'play', extra: Partial<GameHostProps> = {}) => again({ mode, ...extra });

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
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:score', score: 7 }, origin: OPAQUE, source: win }));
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
