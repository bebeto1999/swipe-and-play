/**
 * The postMessage bridge between a host (the feed) and a game in an iframe. Engine games and
 * third-party games speak exactly this protocol, so the feed, the preview recorder and the
 * harness treat every game alike. Every message is a flat object whose `type` starts with `sap:`.
 */
import { isRewardKind, type RewardKind } from './ads';
import { HIT_EVENT, PARTS_EVENT, isHitAnswer, isPartsAnswer, type HitAnswer, type HitBox, type HitTarget, type PartBox, type PartsAnswer } from './hit';

export type Mode = 'preview' | 'play';
export type { RewardKind };
// v1.2 step 5: the editor's hit test (`sap:hit`), answered with `sap:event hit` (`HitAnswer`).
export { HIT_EVENT, isHitAnswer };
export type { HitAnswer, HitBox, HitTarget };
// v2.0 step 2: the editor's callouts (`sap:parts`), answered with `sap:event parts` (`PartsAnswer`).
export { PARTS_EVENT, isPartsAnswer };
export type { PartBox, PartsAnswer };

/**
 * `sap:sound {on}` (step 32): the player's sound setting, sent after `sap:ready` when sound is off and
 * whenever it changes, so a running game follows it at once. The engine player mutes or unmutes
 * (`Player.setMuted`); a third-party build may ignore it (its sound is its own).
 *
 * `sap:reward {reward}` (step 34, the games' ad hook): the player watched a rewarded ad the game offered
 * at its game over, and the game grants it now (`continue`: the run that just ended goes on, the
 * runner's extra life). Sent only to a game that declared the reward (`sap:ready.rewards`, and the
 * over's own `rewards` when it sent them), only in play mode, only after its `sap:over`, and at most
 * once per run. The game resumes the run itself; a game that cannot grant it any more ignores it.
 * A game never shows or loads ads of its own: the host owns every ad slot.
 *
 * `sap:game {game}` (step 35, the editor's inline route): a game that has no URL the game origin could
 * fetch (a draft in the editor, a creation published on this device) is handed to the engine player
 * page opened as `/play/?game=inline` (`INLINE_GAME`). The page asks for it with `sap:event game-wanted`
 * (`INLINE_WANTED_EVENT`) once it listens, and the host sends it then, on the frame's `load` and again
 * whenever the game changes (the live preview). The player accepts it only from an allowed host origin
 * AND from its parent window (the frame's embedder: `GameBridge` checks `source`), validates it again
 * (`resolveInlineGame`: the template's schema, the creator rules, the size cap), resolves its library
 * paths against the host's origin and starts a new player on the same canvas, which says `sap:ready`
 * again (the host then sends the mode). The sandbox, the CSP and every other message are unchanged.
 *
 * Step 36: `sap:game.photos` carries the creator's own pictures the game names by a local `photo:<id>`
 * path (`@sap/shared` photo.ts): `{<path>: <PNG or WebP data URL>}`, only those the game uses. They never
 * left the device; the frame checks each again (`resolveInlineGame`: the type, the signature, the size
 * caps) and loads it as a `data:` image, which the game origin's CSP already allows (`img-src data:`).
 */
export type HostMessage =
  | { type: 'sap:mode'; mode: Mode }
  | { type: 'sap:pause' }
  | { type: 'sap:resume' }
  | { type: 'sap:restart' }
  | { type: 'sap:sound'; on: boolean }
  | { type: 'sap:reward'; reward: RewardKind }
  | { type: 'sap:game'; game: Record<string, unknown>; photos?: Record<string, string> }
  /**
   * v1.2 step 4, the editor's scrubbing preview: the run fast-forwarded to `seconds` (0 to `SEEK_MAX_SECONDS`), then
   * on in `mode` (a preview plays itself from there and loops back there; play: the player's from there).
   */
  | { type: 'sap:seek'; seconds: number; mode: Mode }
  /**
   * v1.2 step 5, the editor's tap to edit: what is drawn at (`x`, `y`), CSS pixels of the game's canvas. The engine
   * player answers `sap:event hit` with `{id, target, box?}` (`HitAnswer`, `@sap/shared` hit.ts): the manifest's
   * part there (an image slot, a scene part, the title, a question or scene of the content) or `target: null`.
   * It changes nothing in the run. Engine games only, and only the editor's preview asks.
   */
  | { type: 'sap:hit'; x: number; y: number; id: number }
  /**
   * v1.2 step 5, the editor's Edit mode: the run's clock goes at `rate` times real time (0.05 to 1; 1 is the
   * game as always), so a creator can tap what moves. Kept for the next game the inline page starts.
   */
  | { type: 'sap:pace'; rate: number }
  /**
   * v2.0 step 2 (`credit0`), the editor's callouts: every part the last frame drew, with its box (`sap:event parts`,
   * `PartsAnswer`: the record `sap:hit` reads, whole). Read-only like `sap:hit`; only the editor's preview asks.
   */
  | { type: 'sap:parts'; id: number }
  /**
   * Part 6, "Share my run" (`@sap/shared/moments`): arm (`on`) or disarm the game origin's rolling recorder for the runs
   * that follow. Sent before `sap:mode play` and whenever it changes; the frame records only during a run of play, and
   * only where it can. A frame without the recorder ignores it.
   */
  | { type: 'sap:keep'; on: boolean }
  /** 2026-12-29: Play was tapped. Sent inside the tap, which Safari then counts as one in the game's page: `sap-own` asks for sound there. A game needs nothing for it. */
  | { type: 'sap:wake' }
  /** Part 6: at game over, the clip of the run that just ended (`sap:clip` back with the same id, once). */
  | { type: 'sap:clip'; id: number };

/** The player page's `game` parameter for a game handed over the bridge (`/play/?game=inline`, step 35). */
export const INLINE_GAME = 'inline';
/** The `sap:event` an inline player page sends when it listens for its game (step 35). */
export const INLINE_WANTED_EVENT = 'game-wanted';

/**
 * `sap:ready.needsVerticalInput` is the game's touch mode (a normal choice since 2026-12-22; the input
 * rule's one escape hatch before). `false` (and missing): swipe mode, every vertical swipe is the feed's.
 * `true`: drag mode, for a game played with drags in any direction: the host runs it in handle mode
 * (its scroller locked while the game plays, a Skip button in the card's top band to move on, step 13)
 * instead of letting the game fight the feed for the swipe.
 *
 * Step 34, the ad hook: `sap:ready.rewards` lists what the game can grant for a rewarded ad (`continue`);
 * missing means none, and the host never offers one. `sap:over.rewards` may narrow it for that game over
 * (an empty list: nothing to continue, say a finished run); missing means what `sap:ready` declared.
 * Unknown reward names are ignored by the host.
 */
export type GameMessage =
  | { type: 'sap:ready'; needsVerticalInput?: boolean; rewards?: string[] }
  | { type: 'sap:score'; score: number }
  | { type: 'sap:over'; score: number; seconds: number; rewards?: string[] }
  | { type: 'sap:event'; name: string; data?: unknown }
  /**
   * Part 6: the frame's answer to `sap:clip`: the clip (a whole video file of the last 10 to 20 s of the run, `ms` long
   * by the frame's own clock) or `problem` (why there is none). UNTRUSTED: a Studio game is a creator's code on the game
   * origin, so the host checks the Blob again (`@sap/shared/moments` `clipBlobOk`, `clipContainerOk`) and the server
   * screens what is posted.
   */
  | { type: 'sap:clip'; id: number; clip?: Blob; ms?: number; width?: number; height?: number; sound?: boolean; problem?: string };

export const HOST_MESSAGE_TYPES = ['sap:mode', 'sap:pause', 'sap:resume', 'sap:restart', 'sap:sound', 'sap:reward', 'sap:game', 'sap:seek', 'sap:hit', 'sap:pace', 'sap:parts', 'sap:keep', 'sap:wake', 'sap:clip'] as const;
/** v1.2 step 5: the slowest Edit-mode pace a host may ask for (`sap:pace`). */
export const PACE_MIN = 0.05;
export const GAME_MESSAGE_TYPES = ['sap:ready', 'sap:score', 'sap:over', 'sap:event', 'sap:clip'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
/** An optional list of reward names: absent, or an array of strings (unknown names are the host's to drop). */
const isRewardList = (value: unknown): boolean => value === undefined || (Array.isArray(value) && value.every((item) => typeof item === 'string'));
/** Step 36: `sap:game.photos`, a plain object of strings (path to data URL). */
const isStringRecord = (value: unknown): boolean => isRecord(value) && !Array.isArray(value) && Object.values(value).every((item) => typeof item === 'string');

export function isHostMessage(value: unknown): value is HostMessage {
  if (!isRecord(value) || typeof value.type !== 'string') return false;
  if (value.type === 'sap:mode') return value.mode === 'preview' || value.mode === 'play';
  if (value.type === 'sap:sound') return typeof value.on === 'boolean';
  if (value.type === 'sap:reward') return isRewardKind(value.reward);
  if (value.type === 'sap:seek') return typeof value.seconds === 'number' && Number.isFinite(value.seconds) && value.seconds >= 0 && value.seconds <= 600 && (value.mode === 'preview' || value.mode === 'play');
  if (value.type === 'sap:hit') return typeof value.x === 'number' && Number.isFinite(value.x) && typeof value.y === 'number' && Number.isFinite(value.y) && typeof value.id === 'number' && Number.isFinite(value.id);
  if (value.type === 'sap:pace') return typeof value.rate === 'number' && Number.isFinite(value.rate) && value.rate >= PACE_MIN && value.rate <= 1;
  if (value.type === 'sap:parts') return typeof value.id === 'number' && Number.isFinite(value.id);
  if (value.type === 'sap:keep') return typeof value.on === 'boolean';
  if (value.type === 'sap:clip') return typeof value.id === 'number' && Number.isFinite(value.id);
  if (value.type === 'sap:game') return isRecord(value.game) && !Array.isArray(value.game) && (value.photos === undefined || isStringRecord(value.photos));
  return (HOST_MESSAGE_TYPES as ReadonlyArray<string>).includes(value.type);
}

export function isGameMessage(value: unknown): value is GameMessage {
  if (!isRecord(value) || typeof value.type !== 'string') return false;
  switch (value.type) {
    case 'sap:ready':
      return (value.needsVerticalInput === undefined || typeof value.needsVerticalInput === 'boolean') && isRewardList(value.rewards);
    case 'sap:score':
      return typeof value.score === 'number';
    case 'sap:over':
      return typeof value.score === 'number' && typeof value.seconds === 'number' && isRewardList(value.rewards);
    case 'sap:event':
      return typeof value.name === 'string';
    case 'sap:clip': {
      if (typeof value.id !== 'number' || !Number.isFinite(value.id)) return false;
      if (typeof value.problem === 'string') return value.clip === undefined;
      const isBlob = typeof Blob !== 'undefined' && value.clip instanceof Blob;
      return isBlob && typeof value.ms === 'number' && Number.isFinite(value.ms) && value.ms >= 0;
    }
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
    const { origin, data, source } = event as MessageEvent;
    if (!this.hostOrigins.includes(origin) || !isHostMessage(data)) return;
    // Step 35: a whole game is taken from the embedder only (the window this bridge posts to), never
    // from another window of an allowed origin (an opener, a popup, a sibling frame).
    if (data.type === 'sap:game' && source !== this.target) return;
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
