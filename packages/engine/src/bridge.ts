/**
 * The postMessage bridge between a host (the feed) and a game in an iframe. Engine games and
 * third-party games speak exactly this protocol, so the feed, the preview recorder and the
 * harness treat every game alike. Every message is a flat object whose `type` starts with `sap:`.
 */
export type Mode = 'preview' | 'play';

/**
 * `sap:sound {on}` (step 32): the player's sound setting, sent after `sap:ready` when sound is off and
 * whenever it changes, so a running game follows it at once. The engine player mutes or unmutes
 * (`Player.setMuted`); a third-party build may ignore it (its sound is its own).
 */
export type HostMessage =
  | { type: 'sap:mode'; mode: Mode }
  | { type: 'sap:pause' }
  | { type: 'sap:resume' }
  | { type: 'sap:restart' }
  | { type: 'sap:sound'; on: boolean };

/**
 * `sap:ready.needsVerticalInput` is the input rule's one escape hatch. Engine games always send
 * `false` (a manifest cannot ask for vertical input). A licensed game the checker (step 40) has
 * tagged as needing a vertical swipe or drag says `true`, and the host runs it in handle mode
 * (an edge handle to leave, step 13) instead of letting the game fight the feed for the swipe.
 * Missing means `false`.
 */
export type GameMessage =
  | { type: 'sap:ready'; needsVerticalInput?: boolean }
  | { type: 'sap:score'; score: number }
  | { type: 'sap:over'; score: number; seconds: number }
  | { type: 'sap:event'; name: string; data?: unknown };

export const HOST_MESSAGE_TYPES = ['sap:mode', 'sap:pause', 'sap:resume', 'sap:restart', 'sap:sound'] as const;
export const GAME_MESSAGE_TYPES = ['sap:ready', 'sap:score', 'sap:over', 'sap:event'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export function isHostMessage(value: unknown): value is HostMessage {
  if (!isRecord(value) || typeof value.type !== 'string') return false;
  if (value.type === 'sap:mode') return value.mode === 'preview' || value.mode === 'play';
  if (value.type === 'sap:sound') return typeof value.on === 'boolean';
  return (HOST_MESSAGE_TYPES as ReadonlyArray<string>).includes(value.type);
}

export function isGameMessage(value: unknown): value is GameMessage {
  if (!isRecord(value) || typeof value.type !== 'string') return false;
  switch (value.type) {
    case 'sap:ready':
      return value.needsVerticalInput === undefined || typeof value.needsVerticalInput === 'boolean';
    case 'sap:score':
      return typeof value.score === 'number';
    case 'sap:over':
      return typeof value.score === 'number' && typeof value.seconds === 'number';
    case 'sap:event':
      return typeof value.name === 'string';
    default:
      return false;
  }
}

/** The part of a Window the bridges post to. */
export interface MessageTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}

type Unsubscribe = () => void;

export interface GameBridgeOptions {
  /** Origins allowed to host this game. Messages from any other origin are dropped unread. */
  hostOrigins: ReadonlyArray<string>;
  /** Where messages go; the parent window by default. */
  target?: MessageTarget;
  /** Where messages arrive; this window by default. */
  listen?: EventTarget;
}

/** The game side: lives inside the iframe, talks to whichever allowed host answers. */
export class GameBridge {
  private readonly hostOrigins: ReadonlyArray<string>;
  private readonly target: MessageTarget;
  private readonly listen: EventTarget;
  private readonly handlers = new Set<(message: HostMessage) => void>();
  private hostOrigin: string | null = null;

  constructor(options: GameBridgeOptions) {
    this.hostOrigins = [...new Set(options.hostOrigins)];
    this.target = options.target ?? window.parent;
    this.listen = options.listen ?? window;
    this.listen.addEventListener('message', this.onMessage);
  }

  /** The origin of the host that last spoke to us, once one has. */
  get host(): string | null {
    return this.hostOrigin;
  }

  send(message: GameMessage): void {
    if (this.hostOrigin) {
      this.target.postMessage(message, this.hostOrigin);
      return;
    }
    // No host has spoken yet (typically `sap:ready`): offer it to each allowed origin. A window
    // only receives the copy addressed to its own origin, so it arrives once.
    for (const origin of this.hostOrigins) this.target.postMessage(message, origin);
  }

  on(handler: (message: HostMessage) => void): Unsubscribe {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  close(): void {
    this.listen.removeEventListener('message', this.onMessage);
    this.handlers.clear();
  }

  private readonly onMessage = (event: Event): void => {
    const { origin, data } = event as MessageEvent;
    if (!this.hostOrigins.includes(origin) || !isHostMessage(data)) return;
    this.hostOrigin = origin;
    for (const handler of this.handlers) handler(data);
  };
}

export interface HostBridgeOptions {
  /** The game origin; messages to and from any other origin are dropped. */
  gameOrigin: string;
  /** The iframe's window. */
  target: MessageTarget;
  /** When given, only messages whose `source` is this window are accepted (the same iframe). */
  source?: unknown;
  listen?: EventTarget;
  /**
   * Step 21: the frame is sandboxed without `allow-same-origin` (a third-party build), so its
   * document's origin is opaque and every message it posts arrives with origin `'null'`. With
   * `opaque`, the bridge accepts `'null'` and nothing else, and ONLY from `source` (required: the
   * constructor throws without one), so no other sandboxed document anywhere can speak for the game.
   * Messages to the game go out with target origin `'*'` (an opaque origin cannot be named) and still
   * only to `target`, that frame's window; they carry no data of the feed's (modes, pause, resume).
   */
  opaque?: boolean;
}

/** The origin a sandboxed document without `allow-same-origin` posts with. */
export const OPAQUE_ORIGIN = 'null';

/** The host side: owned by the feed's game host, one per iframe. */
export class HostBridge {
  private readonly options: HostBridgeOptions;
  private readonly listen: EventTarget;
  private readonly handlers = new Set<(message: GameMessage) => void>();

  constructor(options: HostBridgeOptions) {
    // The opaque origin names no one: it is accepted only with `opaque` and bound to one window.
    if (options.opaque && (options.source === undefined || options.source === null)) throw new Error('HostBridge: an opaque (sandboxed) frame needs its window as `source`');
    if (!options.opaque && options.gameOrigin === OPAQUE_ORIGIN) throw new Error('HostBridge: the origin "null" is accepted only with `opaque` and a `source` window');
    this.options = options;
    this.listen = options.listen ?? window;
    this.listen.addEventListener('message', this.onMessage);
  }

  /** Whether this bridge talks to an opaque-origin (sandboxed third-party) frame. */
  get opaque(): boolean {
    return this.options.opaque === true;
  }

  send(message: HostMessage): void {
    this.options.target.postMessage(message, this.options.opaque ? '*' : this.options.gameOrigin);
  }

  on(handler: (message: GameMessage) => void): Unsubscribe {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  close(): void {
    this.listen.removeEventListener('message', this.onMessage);
    this.handlers.clear();
  }

  private readonly onMessage = (event: Event): void => {
    const { origin, data, source } = event as MessageEvent;
    const expected = this.options.opaque ? OPAQUE_ORIGIN : this.options.gameOrigin;
    if (origin !== expected || !isGameMessage(data)) return;
    if (this.options.source !== undefined && source !== this.options.source) return;
    // Belt and braces: an opaque origin is never accepted without the frame's own window as sender.
    if (this.options.opaque && (source === null || source === undefined)) return;
    for (const handler of this.handlers) handler(data);
  };
}
