import { describe, expect, it, vi } from 'vitest';
import { GameBridge, HostBridge, isGameMessage, isHostMessage, type GameMessage, type HostMessage } from './bridge';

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
  it('accept the protocol and nothing else', () => {
    expect(isHostMessage({ type: 'sap:mode', mode: 'play' })).toBe(true);
    expect(isHostMessage({ type: 'sap:mode', mode: 'sideways' })).toBe(false);
    expect(isHostMessage({ type: 'sap:pause' })).toBe(true);
    expect(isHostMessage({ type: 'sap:score', score: 1 })).toBe(false);
    expect(isGameMessage({ type: 'sap:ready' })).toBe(true);
    expect(isGameMessage({ type: 'sap:over', score: 3, seconds: 12.5 })).toBe(true);
    expect(isGameMessage({ type: 'sap:over', score: 3 })).toBe(false);
    expect(isGameMessage({ type: 'sap:event', name: 'coin' })).toBe(true);
    expect(isGameMessage('sap:ready')).toBe(false);
    expect(isGameMessage(null)).toBe(false);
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
