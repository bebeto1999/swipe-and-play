// @vitest-environment jsdom
// The bridge runs in the browser: its fake windows post real MessageEvents (jsdom; node's MessageEvent takes a MessagePort source only).
import { describe, expect, it, vi } from 'vitest';
import { GameBridge, HIT_EVENT, HostBridge, INLINE_GAME, INLINE_WANTED_EVENT, OPAQUE_ORIGIN, PARTS_EVENT, isGameMessage, isHitAnswer, isHostMessage, isPartsAnswer, type GameMessage, type HostMessage } from './bridge';

const FEED = 'http://feed.test';
const GAMES = 'http://games.test';

/** Two fake windows: posting on one dispatches a MessageEvent on the other, like the browser. */
function pair() {
  const feedWindow = new EventTarget();
  const gameWindow = new EventTarget();
  const post = (to: EventTarget, from: unknown, origin: string, matches: string) => (message: unknown, targetOrigin: string) => {
    if (targetOrigin !== '*' && targetOrigin !== matches) return; // the browser drops it silently
    to.dispatchEvent(new MessageEvent('message', { data: message, origin, source: from as Window }));
  };
  const iframeWindow = { postMessage: post(gameWindow, feedWindow, FEED, GAMES) };
  const parentWindow = { postMessage: post(feedWindow, gameWindow, GAMES, FEED) };
  return { feedWindow, gameWindow, iframeWindow, parentWindow };
}

describe('message guards', () => {
  it('carry the editor’s tap to edit and pace (v1.2 step 5): sap:hit {x, y, id}, sap:pace {rate} within 0.05..1', () => {
    expect(isHostMessage({ type: 'sap:hit', x: 12.5, y: 300, id: 4 })).toBe(true);
    expect(isHostMessage({ type: 'sap:hit', x: 12, y: '300', id: 4 })).toBe(false);
    expect(isHostMessage({ type: 'sap:hit', x: Number.NaN, y: 3, id: 4 })).toBe(false);
    expect(isHostMessage({ type: 'sap:hit', x: 1, y: 3 })).toBe(false);
    expect(isHostMessage({ type: 'sap:pace', rate: 0.4 })).toBe(true);
    expect(isHostMessage({ type: 'sap:pace', rate: 1 })).toBe(true);
    expect(isHostMessage({ type: 'sap:pace', rate: 0 })).toBe(false);
    expect(isHostMessage({ type: 'sap:pace', rate: 2 })).toBe(false);
    // The answer is an ordinary sap:event; its data is checked by the host.
    expect(isGameMessage({ type: 'sap:event', name: HIT_EVENT, data: { id: 4, target: { kind: 'slot', id: 'runner' } } })).toBe(true);
    expect(isHitAnswer({ id: 4, target: { kind: 'slot', id: 'runner' }, box: { x: 1, y: 2, w: 3, h: 4 } })).toBe(true);
    expect(isHitAnswer({ id: 4, target: null })).toBe(true);
    expect(isHitAnswer({ id: 4, target: { kind: 'slot', id: 'Runner!' } })).toBe(false);
    expect(isHitAnswer({ id: 4, target: { kind: 'question', index: -1 } })).toBe(false);
    expect(isHitAnswer({ id: 4, target: { kind: 'scene', index: 2, choice: 1 }, box: { x: 1 } })).toBe(false);
    expect(isHitAnswer({ target: null })).toBe(false);
  });

  it('carry the editor’s callouts (v2.0 step 2): sap:parts {id}, answered as an ordinary sap:event parts', () => {
    expect(isHostMessage({ type: 'sap:parts', id: 7 })).toBe(true);
    expect(isHostMessage({ type: 'sap:parts' })).toBe(false);
    expect(isHostMessage({ type: 'sap:parts', id: Number.NaN })).toBe(false);
    expect(isGameMessage({ type: 'sap:event', name: PARTS_EVENT, data: { id: 7, parts: [] } })).toBe(true);
    expect(isPartsAnswer({ id: 7, parts: [{ target: { kind: 'part', id: 'sky' }, box: { x: 0, y: 0, w: 360, h: 640 } }] })).toBe(true);
    expect(isPartsAnswer({ id: 7, parts: [{ target: { kind: 'part', id: 'sky' } }] })).toBe(false);
  });

  it('accept the protocol and nothing else', () => {
    expect(isHostMessage({ type: 'sap:mode', mode: 'play' })).toBe(true);
    expect(isHostMessage({ type: 'sap:mode', mode: 'sideways' })).toBe(false);
    expect(isHostMessage({ type: 'sap:pause' })).toBe(true);
    expect(isHostMessage({ type: 'sap:score', score: 1 })).toBe(false);
    // Step 32: the sound setting, a boolean `on` and nothing looser.
    expect(isHostMessage({ type: 'sap:sound', on: false })).toBe(true);
    expect(isHostMessage({ type: 'sap:sound', on: true })).toBe(true);
    expect(isHostMessage({ type: 'sap:sound', on: 'off' })).toBe(false);
    expect(isHostMessage({ type: 'sap:sound' })).toBe(false);
    expect(isGameMessage({ type: 'sap:ready' })).toBe(true);
    expect(isGameMessage({ type: 'sap:over', score: 3, seconds: 12.5 })).toBe(true);
    expect(isGameMessage({ type: 'sap:over', score: 3 })).toBe(false);
    expect(isGameMessage({ type: 'sap:event', name: 'coin' })).toBe(true);
    expect(isGameMessage('sap:ready')).toBe(false);
    expect(isGameMessage(null)).toBe(false);
  });

  it('carry the ad hook (step 34): the host grants a known reward; the game declares rewards as a list', () => {
    expect(isHostMessage({ type: 'sap:reward', reward: 'continue' })).toBe(true);
    expect(isHostMessage({ type: 'sap:reward', reward: 'coins' })).toBe(false);
    expect(isHostMessage({ type: 'sap:reward' })).toBe(false);
    expect(isGameMessage({ type: 'sap:ready', needsVerticalInput: false, rewards: ['continue'] })).toBe(true);
    expect(isGameMessage({ type: 'sap:ready', rewards: ['continue', 'a-future-one'] }), 'unknown names are the host’s to drop').toBe(true);
    expect(isGameMessage({ type: 'sap:ready', rewards: 'continue' })).toBe(false);
    expect(isGameMessage({ type: 'sap:ready', rewards: [1] })).toBe(false);
    expect(isGameMessage({ type: 'sap:over', score: 3, seconds: 4, rewards: [] })).toBe(true);
    expect(isGameMessage({ type: 'sap:over', score: 3, seconds: 4, rewards: {} })).toBe(false);
  });

  it('round-trip a declared reward and its grant (step 34)', () => {
    const { feedWindow, gameWindow, iframeWindow, parentWindow } = pair();
    const host = new HostBridge({ gameOrigin: GAMES, target: iframeWindow, source: gameWindow, listen: feedWindow });
    const game = new GameBridge({ hostOrigins: [FEED], target: parentWindow, listen: gameWindow });
    const fromGame: GameMessage[] = [];
    const fromHost: HostMessage[] = [];
    host.on((m) => fromGame.push(m));
    game.on((m) => fromHost.push(m));
    game.send({ type: 'sap:ready', needsVerticalInput: false, rewards: ['continue'] });
    host.send({ type: 'sap:mode', mode: 'play' });
    game.send({ type: 'sap:over', score: 4, seconds: 3.5, rewards: ['continue'] });
    host.send({ type: 'sap:reward', reward: 'continue' });
    expect(fromGame.map((m) => m.type)).toEqual(['sap:ready', 'sap:over']);
    expect(fromHost).toEqual([{ type: 'sap:mode', mode: 'play' }, { type: 'sap:reward', reward: 'continue' }]);
    host.close();
    game.close();
  });
});

describe('part 6: the rolling clip messages', () => {
  it('sap:keep and sap:clip go from the host; a clip or a problem comes back, nothing half', () => {
    expect(isHostMessage({ type: 'sap:keep', on: true })).toBe(true);
    expect(isHostMessage({ type: 'sap:keep', on: 'yes' })).toBe(false);
    expect(isHostMessage({ type: 'sap:clip', id: 3 })).toBe(true);
    expect(isHostMessage({ type: 'sap:clip', id: Number.NaN })).toBe(false);
    const clip = new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], { type: 'video/webm' });
    expect(isGameMessage({ type: 'sap:clip', id: 3, clip, ms: 12_000, width: 480, height: 854, sound: true })).toBe(true);
    expect(isGameMessage({ type: 'sap:clip', id: 3, problem: 'short' })).toBe(true);
    // A problem with a clip, a clip that is not a Blob, a length that is not a number: dropped.
    expect(isGameMessage({ type: 'sap:clip', id: 3, problem: 'short', clip })).toBe(false);
    expect(isGameMessage({ type: 'sap:clip', id: 3, clip: 'data:video/webm;base64,AAAA', ms: 1000 })).toBe(false);
    expect(isGameMessage({ type: 'sap:clip', id: 3, clip, ms: -1 })).toBe(false);
    expect(isGameMessage({ type: 'sap:clip', clip, ms: 1000 })).toBe(false);
  });
});

describe('GameBridge and HostBridge', () => {
  it('round-trip ready, mode, score and over between the two sides', () => {
    const { feedWindow, gameWindow, iframeWindow, parentWindow } = pair();
    const host = new HostBridge({ gameOrigin: GAMES, target: iframeWindow, source: gameWindow, listen: feedWindow });
    const game = new GameBridge({ hostOrigins: [FEED], target: parentWindow, listen: gameWindow });
    const fromGame: GameMessage[] = [];
    const fromHost: HostMessage[] = [];
    host.on((m) => fromGame.push(m));
    game.on((m) => fromHost.push(m));

    game.send({ type: 'sap:ready', needsVerticalInput: false });
    host.send({ type: 'sap:mode', mode: 'play' });
    expect(game.host).toBe(FEED);
    game.send({ type: 'sap:score', score: 2 });
    game.send({ type: 'sap:over', score: 2, seconds: 9.5 });
    host.send({ type: 'sap:restart' });

    expect(fromGame).toEqual([
      { type: 'sap:ready', needsVerticalInput: false },
      { type: 'sap:score', score: 2 },
      { type: 'sap:over', score: 2, seconds: 9.5 },
    ]);
    expect(fromHost).toEqual([{ type: 'sap:mode', mode: 'play' }, { type: 'sap:restart' }]);
    host.close();
    game.close();
  });

  it('drop messages from other origins, other sources and other protocols', () => {
    const { feedWindow, gameWindow, iframeWindow, parentWindow } = pair();
    const host = new HostBridge({ gameOrigin: GAMES, target: iframeWindow, source: gameWindow, listen: feedWindow });
    const game = new GameBridge({ hostOrigins: [FEED], target: parentWindow, listen: gameWindow });
    const hostSaw = vi.fn();
    const gameSaw = vi.fn();
    host.on(hostSaw);
    game.on(gameSaw);

    const src = gameWindow as unknown as Window;
    feedWindow.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:score', score: 9 }, origin: 'http://evil.test', source: src }));
    feedWindow.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:score', score: 9 }, origin: GAMES, source: null }));
    feedWindow.dispatchEvent(new MessageEvent('message', { data: { type: 'ad:loaded' }, origin: GAMES, source: src }));
    gameWindow.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:mode', mode: 'play' }, origin: 'http://evil.test' }));
    gameWindow.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:pause' }, origin: FEED }));

    expect(hostSaw).not.toHaveBeenCalled();
    expect(gameSaw).toHaveBeenCalledTimes(1);
    expect(gameSaw).toHaveBeenCalledWith({ type: 'sap:pause' });
  });

  it('round-trip with a sandboxed third-party frame (step 21): its opaque origin "null" is accepted from its own window, and the host posts with "*" to that window only', () => {
    const feedWindow = new EventTarget();
    const gameWindow = new EventTarget();
    // The browser: the game document's origin is opaque, so what it posts arrives as 'null'; the
    // feed must post with '*' (an opaque origin cannot be named as a target).
    const targets: string[] = [];
    const iframeWindow = {
      postMessage: (message: unknown, targetOrigin: string) => {
        targets.push(targetOrigin);
        if (targetOrigin === '*') gameWindow.dispatchEvent(new MessageEvent('message', { data: message, origin: FEED, source: feedWindow as unknown as Window }));
      },
    };
    const parentWindow = { postMessage: (message: unknown, targetOrigin: string) => targetOrigin === FEED && feedWindow.dispatchEvent(new MessageEvent('message', { data: message, origin: 'null', source: gameWindow as unknown as Window })) };
    const host = new HostBridge({ gameOrigin: GAMES, target: iframeWindow, source: gameWindow, listen: feedWindow, opaque: true });
    const game = new GameBridge({ hostOrigins: [FEED], target: parentWindow, listen: gameWindow });
    const fromGame: GameMessage[] = [];
    const fromHost: HostMessage[] = [];
    host.on((m) => fromGame.push(m));
    game.on((m) => fromHost.push(m));
    expect(host.opaque).toBe(true);

    game.send({ type: 'sap:ready', needsVerticalInput: false });
    host.send({ type: 'sap:mode', mode: 'play' });
    game.send({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } });
    game.send({ type: 'sap:score', score: 3 });
    game.send({ type: 'sap:over', score: 3, seconds: 4.2 });
    host.send({ type: 'sap:pause' });

    expect(fromGame.map((m) => m.type)).toEqual(['sap:ready', 'sap:event', 'sap:score', 'sap:over']);
    expect(fromHost).toEqual([{ type: 'sap:mode', mode: 'play' }, { type: 'sap:pause' }]);
    expect(targets).toEqual(['*', '*']);
    host.close();
    game.close();
  });

  it('never takes the opaque origin from anywhere but the frame’s own window, and never without opaque mode', () => {
    const feedWindow = new EventTarget();
    const gameWindow = new EventTarget();
    const otherSandbox = new EventTarget();
    const target = { postMessage: vi.fn() };
    const third = new HostBridge({ gameOrigin: GAMES, target, source: gameWindow, listen: feedWindow, opaque: true });
    const engine = new HostBridge({ gameOrigin: GAMES, target, source: gameWindow, listen: feedWindow });
    const thirdSaw = vi.fn();
    const engineSaw = vi.fn();
    third.on(thirdSaw);
    engine.on(engineSaw);
    const post = (origin: string, source: unknown) => feedWindow.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:score', score: 9 }, origin, source: source as Window | null }));

    post('null', otherSandbox); // another sandboxed document (any site can make one): refused
    post('null', null); // no sender: refused
    post(GAMES, gameWindow); // the game origin itself: an opaque frame never posts with it
    expect(thirdSaw).not.toHaveBeenCalled();
    expect(engineSaw, 'the engine bridge takes its own origin').toHaveBeenCalledTimes(1);

    post('null', gameWindow); // the frame's own window, opaque: the third-party bridge only
    expect(thirdSaw).toHaveBeenCalledTimes(1);
    expect(engineSaw, 'an engine bridge never takes "null"').toHaveBeenCalledTimes(1);

    third.send({ type: 'sap:resume' });
    engine.send({ type: 'sap:resume' });
    expect(target.postMessage.mock.calls.map((c) => c[1])).toEqual(['*', GAMES]);

    expect(() => new HostBridge({ gameOrigin: GAMES, target, listen: feedWindow, opaque: true }), 'opaque needs the frame’s window').toThrow(/source/);
    expect(() => new HostBridge({ gameOrigin: GAMES, target, source: null, listen: feedWindow, opaque: true })).toThrow(/source/);
    expect(() => new HostBridge({ gameOrigin: OPAQUE_ORIGIN, target, source: gameWindow, listen: feedWindow }), '"null" as a plain game origin').toThrow(/opaque/);
    third.close();
    engine.close();
  });

  it('offers a message to every allowed origin until a host has spoken', () => {
    const target = { postMessage: vi.fn() };
    const listen = new EventTarget();
    const game = new GameBridge({ hostOrigins: [FEED, 'http://staging.test', FEED], target, listen });
    game.send({ type: 'sap:ready' });
    expect(target.postMessage.mock.calls.map((c) => c[1])).toEqual([FEED, 'http://staging.test']);
    listen.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:mode', mode: 'preview' }, origin: 'http://staging.test' }));
    target.postMessage.mockClear();
    game.send({ type: 'sap:score', score: 1 });
    expect(target.postMessage).toHaveBeenCalledTimes(1);
    expect(target.postMessage).toHaveBeenCalledWith({ type: 'sap:score', score: 1 }, 'http://staging.test');
  });
});

describe('the inline route (step 35): a game handed over the bridge', () => {
  const game = { id: 'draft-1', template: 'runner' };
  const deliver = (listen: EventTarget, origin: string, source: unknown, data: unknown = { type: 'sap:game', game }) =>
    listen.dispatchEvent(new MessageEvent('message', { data, origin, source: source as Window }));

  it('is a host message only with a game object', () => {
    expect(isHostMessage({ type: 'sap:game', game })).toBe(true);
    expect(isHostMessage({ type: 'sap:game' })).toBe(false);
    expect(isHostMessage({ type: 'sap:game', game: '{"id":"x"}' })).toBe(false);
    expect(isHostMessage({ type: 'sap:game', game: [1] })).toBe(false);
    expect(isHostMessage({ type: 'sap:game', game: null })).toBe(false);
    // Step 36: the creator's own pictures may come with it, as a plain object of strings.
    expect(isHostMessage({ type: 'sap:game', game, photos: { 'photo:p-abcdefghij': 'data:image/png;base64,AAAA' } })).toBe(true);
    expect(isHostMessage({ type: 'sap:game', game, photos: {} })).toBe(true);
    expect(isHostMessage({ type: 'sap:game', game, photos: ['data:image/png;base64,AAAA'] })).toBe(false);
    expect(isHostMessage({ type: 'sap:game', game, photos: { 'photo:p-abcdefghij': 42 } })).toBe(false);
    expect(isHostMessage({ type: 'sap:game', game, photos: 'data:image/png;base64,AAAA' })).toBe(false);
    expect(INLINE_GAME).toBe('inline');
    expect(INLINE_WANTED_EVENT).toBe('game-wanted');
  });

  it('is accepted from an allowed host origin AND the embedder window only', () => {
    const parent = { postMessage: vi.fn() };
    const listen = new EventTarget();
    const bridge = new GameBridge({ hostOrigins: [FEED], target: parent, listen });
    const seen: HostMessage[] = [];
    bridge.on((m) => seen.push(m));

    deliver(listen, FEED, parent);
    expect(seen).toEqual([{ type: 'sap:game', game }]);

    deliver(listen, 'http://evil.test', parent); // another origin, even from the parent window
    deliver(listen, FEED, { postMessage: vi.fn() }); // an allowed origin, another window (an opener, a sibling)
    deliver(listen, FEED, null); // no window at all
    expect(seen).toHaveLength(1);

    // The other messages keep step 8's rule (an allowed origin, any window).
    deliver(listen, FEED, null, { type: 'sap:pause' });
    expect(seen.map((m) => m.type)).toEqual(['sap:game', 'sap:pause']);
    bridge.close();
  });

  it('travels from a HostBridge to the frame like any host message', () => {
    const { feedWindow, gameWindow, iframeWindow } = pair();
    const host = new HostBridge({ gameOrigin: GAMES, target: iframeWindow, source: gameWindow, listen: feedWindow });
    // The frame's parent is the window the host's messages come from (feedWindow in this pair).
    const frame = new GameBridge({ hostOrigins: [FEED], target: feedWindow as unknown as { postMessage: () => void }, listen: gameWindow });
    const seen: HostMessage[] = [];
    frame.on((m) => seen.push(m));
    host.send({ type: 'sap:game', game });
    expect(seen).toEqual([{ type: 'sap:game', game }]);
    host.close();
    frame.close();
  });
});
