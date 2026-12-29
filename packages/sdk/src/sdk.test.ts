import { HOST_MESSAGE_TYPES, isGameMessage } from '@sap/shared/bridge';
import { describe, expect, it, vi } from 'vitest';
import { REWARD_KINDS as SHARED_REWARDS } from '@sap/shared';
import { createSdk, readHostMessage, REWARD_KINDS, SAFE_AREA_TOP_PX, SAP, SDK_HOST_TYPES, SDK_LISTENER_MARK, SDK_VERSION, type SdkHost } from './sdk';

const FEED = 'https://feed.example';

interface Posted {
  message: Record<string, unknown>;
  origin: string;
}

/** A game page in a frame: a parent that records what it is sent, listeners, a clock and animation frames. */
function framedPage({ search = '' }: { search?: string } = {}) {
  const posted: Posted[] = [];
  const parent = { postMessage: (message: unknown, origin: string) => void posted.push({ message: message as Record<string, unknown>, origin }) };
  const self = { postMessage: vi.fn() };
  const listeners = new Map<string, Array<(event: Event) => void>>();
  const frames: Array<(time: number) => void> = [];
  let clock = 1000;
  const host: SdkHost & { postMessage: typeof self.postMessage } = {
    parent,
    postMessage: self.postMessage,
    addEventListener: (type, listener) => void listeners.set(type, [...(listeners.get(type) ?? []), listener]),
    requestAnimationFrame: (callback) => frames.push(callback),
    performance: { now: () => clock },
    location: { search },
    setTimeout: (callback) => callback(),
  };
  const dispatch = (type: string, event: object) => {
    for (const listener of listeners.get(type) ?? []) listener(event as Event);
  };
  return {
    host,
    posted,
    self,
    listeners,
    /** A message from the parent (the feed) unless another source is given. */
    send: (data: unknown, { source = parent as unknown, origin = FEED }: { source?: unknown; origin?: string } = {}) => dispatch('message', { data, source, origin }),
    touch: (type: string, touches = 0) => dispatch(type, { type, touches: { length: touches } }),
    advance: (ms: number) => void (clock += ms),
    frame: () => {
      const due = frames.splice(0);
      for (const callback of due) callback(clock);
    },
    types: () => posted.map((p) => p.message.type),
    last: () => posted[posted.length - 1]?.message,
    messages: (type: string) => posted.filter((p) => p.message.type === type).map((p) => p.message),
  };
}

describe('the SDK surface', () => {
  it('is version 1.1.0', () => {
    expect(SDK_VERSION).toBe('1.1.0');
    expect(createSdk(framedPage().host).version).toBe('1.1.0');
  });

  it('is inert without a window (Node), and the module instance is that one here', () => {
    expect(SAP.framed).toBe(false);
    expect(() => SAP.ready()).not.toThrow();
    expect(() => SAP.score(1)).not.toThrow();
  });

  // v1.2 step 4: sap:seek (the editor's scrubbing preview) is engine-only too: GameHost never sends it to a build.
  // v1.2 step 5: so are sap:hit and sap:pace (the editor's tap to edit and its Edit-mode pace).
  // Part 6: sap:keep and sap:clip belong to the game origin's rolling recorder (/assets/sap-keep-<sha8>.js), not the SDK.
  it('speaks the bridge: every host type but the engine-only sap:game, sap:seek, sap:hit, sap:pace and sap:parts and the recorder sap:keep and sap:clip, the same rewards', () => {
    const engineOnly = ['sap:game', 'sap:seek', 'sap:hit', 'sap:pace', 'sap:parts', 'sap:keep', 'sap:wake', 'sap:clip'];
    expect([...SDK_HOST_TYPES].sort()).toEqual(HOST_MESSAGE_TYPES.filter((t) => !engineOnly.includes(t)).sort());
    expect([...REWARD_KINDS]).toEqual([...SHARED_REWARDS]);
    expect(readHostMessage({ type: 'sap:mode', mode: 'play' })).toEqual({ type: 'sap:mode', mode: 'play' });
    expect(readHostMessage({ type: 'sap:mode', mode: 'fast' })).toBeNull();
    expect(readHostMessage({ type: 'sap:sound', on: 'yes' })).toBeNull();
    expect(readHostMessage({ type: 'sap:reward', reward: 'gold' })).toBeNull();
    expect(readHostMessage({ type: 'sap:game', game: {} })).toBeNull();
    expect(readHostMessage({ type: 'sap:seek', seconds: 3, mode: 'preview' })).toBeNull();
    expect(readHostMessage({ type: 'sap:hit', x: 10, y: 20, id: 1 })).toBeNull();
    expect(readHostMessage({ type: 'sap:pace', rate: 0.4 })).toBeNull();
    expect(readHostMessage({ type: 'sap:parts', id: 1 })).toBeNull();
    expect(readHostMessage('sap:pause')).toBeNull();
  });
});

describe('what each call posts', () => {
  it('ready posts sap:ready to the parent with "*" until the host speaks, then to the host origin', () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    sdk.ready();
    expect(page.posted[0]).toEqual({ message: { type: 'sap:ready', needsVerticalInput: false }, origin: '*' });
    page.send({ type: 'sap:mode', mode: 'preview' });
    sdk.event('hello');
    expect(page.posted.at(-1)).toEqual({ message: { type: 'sap:event', name: 'hello' }, origin: FEED });
    sdk.ready({ needsVerticalInput: true, rewards: ['continue'] });
    expect(page.last()).toEqual({ type: 'sap:ready', needsVerticalInput: true, rewards: ['continue'] });
  });

  it('posts only to the parent, never to its own window, and every message is a valid bridge message', () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    sdk.ready({ rewards: ['continue'] });
    page.send({ type: 'sap:mode', mode: 'play' });
    page.frame();
    sdk.score(3);
    page.advance(2000);
    sdk.over(3);
    sdk.event('intro', { mode: 'play', seconds: 2 });
    page.touch('touchstart', 1);
    page.touch('touchend', 0);
    expect(page.self.postMessage).not.toHaveBeenCalled();
    expect(page.types()).toEqual(['sap:ready', 'sap:event', 'sap:score', 'sap:over', 'sap:event', 'sap:event', 'sap:event']);
    for (const { message } of page.posted) expect(isGameMessage(message), JSON.stringify(message)).toBe(true);
  });

  it('score posts sap:score in play and drops it in preview; bad numbers are dropped', () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    sdk.ready();
    page.send({ type: 'sap:mode', mode: 'preview' });
    sdk.score(5);
    sdk.over(5);
    expect(page.messages('sap:score')).toEqual([]);
    expect(page.messages('sap:over')).toEqual([]);
    page.send({ type: 'sap:mode', mode: 'play' });
    sdk.score(Number.NaN);
    sdk.score(7);
    expect(page.messages('sap:score')).toEqual([{ type: 'sap:score', score: 7 }]);
    warn.mockRestore();
  });

  it('over posts the score with the seconds played, pauses left out', () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    sdk.ready();
    page.send({ type: 'sap:mode', mode: 'play' });
    page.advance(3000);
    page.send({ type: 'sap:pause' });
    page.advance(10_000);
    page.send({ type: 'sap:resume' });
    page.advance(1500);
    sdk.over(12);
    expect(page.last()).toEqual({ type: 'sap:over', score: 12, seconds: 4.5 });
    sdk.over(1, { seconds: 9.94 });
    expect(page.last()).toEqual({ type: 'sap:over', score: 1, seconds: 9.9 });
  });

  it('event posts sap:event with or without data; first-frame goes once per start', () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    sdk.ready({ firstFrame: 'manual' });
    page.send({ type: 'sap:mode', mode: 'play' });
    page.frame();
    expect(page.messages('sap:event')).toEqual([]);
    sdk.event('level', { n: 2 });
    sdk.firstFrame();
    sdk.firstFrame();
    sdk.event('first-frame');
    expect(page.messages('sap:event')).toEqual([
      { type: 'sap:event', name: 'level', data: { n: 2 } },
      { type: 'sap:event', name: 'first-frame', data: { mode: 'play' } },
    ]);
  });

  it('sends first-frame by itself on the first animation frame after each start', () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    sdk.ready();
    page.send({ type: 'sap:mode', mode: 'preview' });
    expect(page.messages('sap:event')).toEqual([]);
    page.frame();
    page.send({ type: 'sap:restart' });
    page.frame();
    page.send({ type: 'sap:mode', mode: 'play' });
    page.frame();
    page.frame();
    expect(page.messages('sap:event').map((m) => m.data)).toEqual([{ mode: 'preview' }, { mode: 'preview' }, { mode: 'play' }]);
  });

  it('reports fingers on touch start and end (marked as the SDK own listeners)', () => {
    const page = framedPage();
    createSdk(page.host);
    page.touch('touchstart', 1);
    page.touch('touchend', 1);
    page.touch('touchcancel', 0);
    expect(page.messages('sap:event').map((m) => m.data)).toEqual([{ down: true }, { down: true }, { down: false }]);
    const marked = page.listeners.get('touchstart')?.[0] as unknown as Record<string, unknown>;
    expect(marked[SDK_LISTENER_MARK]).toBe(true);
  });
});

describe('what the host says', () => {
  it('onMode hears every start, with restarts; onPause and onResume once each', () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    const starts: unknown[] = [];
    const held: string[] = [];
    sdk.onMode((mode, info) => starts.push([mode, info.restart]));
    sdk.onPause(() => held.push('pause'));
    const off = sdk.onResume(() => held.push('resume'));
    page.send({ type: 'sap:restart' });
    page.send({ type: 'sap:mode', mode: 'preview' });
    page.send({ type: 'sap:mode', mode: 'play' });
    page.send({ type: 'sap:restart' });
    page.send({ type: 'sap:pause' });
    page.send({ type: 'sap:pause' });
    expect(sdk.paused).toBe(true);
    page.send({ type: 'sap:resume' });
    off();
    page.send({ type: 'sap:pause' });
    page.send({ type: 'sap:resume' });
    expect(starts).toEqual([
      ['preview', false],
      ['play', false],
      ['play', true],
    ]);
    expect(held).toEqual(['pause', 'resume', 'pause']);
    expect(sdk.mode).toBe('play');
  });

  it('takes messages from the parent window only, whatever their origin claims', () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    const starts: string[] = [];
    sdk.onMode((mode) => starts.push(mode));
    page.send({ type: 'sap:mode', mode: 'play' }, { source: {} });
    page.send({ type: 'sap:mode', mode: 'play' }, { source: null });
    page.send({ type: 'sap:mode', mode: 'play' }, { source: page.host });
    expect(starts).toEqual([]);
    page.send({ type: 'sap:mode', mode: 'play' }, { origin: 'null' });
    expect(starts).toEqual(['play']);
  });

  it('onSound follows the setting', () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    const heard: boolean[] = [];
    sdk.onSound((on) => heard.push(on));
    page.send({ type: 'sap:sound', on: false });
    expect(sdk.sound).toBe(false);
    page.send({ type: 'sap:sound', on: true });
    expect(heard).toEqual([false, true]);
  });

  it('a handler that throws does not stop the others', () => {
    const page = framedPage();
    const later: Array<() => void> = [];
    page.host.setTimeout = (callback) => later.push(callback);
    const sdk = createSdk(page.host);
    const heard: string[] = [];
    sdk.onMode(() => {
      throw new Error('game bug');
    });
    sdk.onMode((mode) => heard.push(mode));
    page.send({ type: 'sap:mode', mode: 'play' });
    expect(heard).toEqual(['play']);
    expect(() => later[0]?.()).toThrow('game bug');
  });
});

describe('the rewarded hook (step 34)', () => {
  it('rewarded() resolves with the reward the host grants after a game over, and the run goes on', async () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    const granted: string[] = [];
    sdk.onReward((reward) => granted.push(reward));
    sdk.ready({ rewards: ['continue'] });
    page.send({ type: 'sap:mode', mode: 'play' });
    page.advance(2000);
    page.send({ type: 'sap:reward', reward: 'continue' }); // before the game over: ignored
    sdk.over(4);
    const reward = sdk.rewarded();
    page.advance(8000); // the ad
    page.send({ type: 'sap:reward', reward: 'continue' });
    await expect(reward).resolves.toBe('continue');
    expect(granted).toEqual(['continue']);
    page.advance(1000);
    sdk.over(9);
    expect(page.last()).toEqual({ type: 'sap:over', score: 9, seconds: 3 });
  });

  it('rewarded() resolves null when the offer goes (a new start) or when nothing was declared', async () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    sdk.ready();
    page.send({ type: 'sap:mode', mode: 'play' });
    sdk.over(1);
    await expect(sdk.rewarded()).resolves.toBeNull();
    sdk.ready({ rewards: ['continue'] });
    page.send({ type: 'sap:mode', mode: 'play' });
    sdk.over(2, { rewards: [] });
    expect(page.last()).toEqual({ type: 'sap:over', score: 2, seconds: 0, rewards: [] });
    const gone = sdk.rewarded();
    page.send({ type: 'sap:reward', reward: 'continue' }); // not offered for this game over
    page.send({ type: 'sap:restart' });
    await expect(gone).resolves.toBeNull();
  });
});

describe('the safe area and a page on its own', () => {
  it('keeps the top band, in drag mode too (1.1.0: the feed’s Skip button sits in the band; no strip on the right edge)', () => {
    const page = framedPage();
    const sdk = createSdk(page.host);
    expect(sdk.safeArea()).toEqual({ top: SAFE_AREA_TOP_PX, right: 0, bottom: 0, left: 0 });
    sdk.ready({ needsVerticalInput: true });
    expect(sdk.safeArea()).toEqual({ top: SAFE_AREA_TOP_PX, right: 0, bottom: 0, left: 0 });
  });

  it('drag mode hands every touch on the page to the game (touch-action: none, by CSSOM); swipe mode leaves the page’s own rule', () => {
    const style = { setProperty: vi.fn(), removeProperty: vi.fn() };
    const page = framedPage();
    const host = { ...page.host, document: { documentElement: { style } } as unknown as Document };
    const sdk = createSdk(host);
    sdk.ready();
    expect(style.setProperty).not.toHaveBeenCalled();
    expect(style.removeProperty, 'a page’s own rule is never touched').not.toHaveBeenCalled();
    sdk.ready({ needsVerticalInput: true });
    expect(style.setProperty).toHaveBeenCalledWith('touch-action', 'none');
    expect(page.last()).toMatchObject({ type: 'sap:ready', needsVerticalInput: true });
    sdk.ready({ needsVerticalInput: false });
    expect(style.removeProperty, 'only what the SDK set is taken back').toHaveBeenCalledWith('touch-action');
    // Without a document (a worker, a test window) it still says ready.
    const bare = createSdk(framedPage().host);
    expect(() => bare.ready({ needsVerticalInput: true })).not.toThrow();
  });

  it('opened on its own it says ready to itself, waits, and ?mode= starts a run (like the engine player page)', () => {
    const make = (search: string) => {
      const posted: unknown[] = [];
      const host = { postMessage: (message: unknown) => posted.push(message), addEventListener: () => undefined, location: { search }, setTimeout: (callback: () => void) => callback() } as unknown as SdkHost & { parent: unknown };
      (host as { parent: unknown }).parent = host;
      return { sdk: createSdk(host), posted };
    };
    const starts: string[] = [];
    const alone = make('');
    alone.sdk.onMode((mode) => starts.push(mode));
    alone.sdk.ready();
    expect(alone.sdk.framed).toBe(false);
    expect(alone.posted).toEqual([{ type: 'sap:ready', needsVerticalInput: false }]);
    expect(starts).toEqual([]);
    for (const search of ['?mode=play', '?mode=preview', '?mode=fast']) {
      const page = make(search);
      page.sdk.onMode((mode) => starts.push(mode));
      page.sdk.ready();
    }
    expect(starts).toEqual(['play', 'preview']);
  });
});
