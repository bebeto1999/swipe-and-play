/*! @sap/sdk 1.0.0: the Swipe And Play game SDK (types). Developer guide: docs/sdk.md. One file, no dependencies.
 * Generated from packages/sdk/src/sdk.ts by `npm run sdk`: do not edit. */
/**
 * @sap/sdk: the Swipe And Play game SDK (step 40), the game side of the platform bridge for
 * third-party HTML5 games. One small file, no dependencies; `docs/sdk.md` is the developer guide.
 *
 * Your game runs in an iframe of the feed, sandboxed with `allow-scripts` alone: its document has an
 * opaque origin ("null"), no storage, no cookies, no popups. It talks to the feed (the host) only by
 * postMessage, flat objects whose `type` starts with `sap:` (the protocol of `@sap/engine` bridge.ts):
 *
 *   game to host: `sap:ready {needsVerticalInput?, rewards?}`, `sap:score {score}`,
 *                 `sap:over {score, seconds, rewards?}`, `sap:event {name, data?}`
 *   host to game: `sap:mode {mode: 'preview' | 'play'}`, `sap:pause`, `sap:resume`, `sap:restart`,
 *                 `sap:sound {on}`, `sap:reward {reward}`
 *
 * The SDK posts to the parent window only (with `'*'` until the host has spoken: a sandboxed page
 * cannot know the feed's origin; then to the host's own origin) and takes messages from the parent
 * window only. It also does three things for you: it sends `sap:event first-frame {mode}` on the
 * first animation frame after each start (the card reveals your game on it), `sap:event finger
 * {down}` on every touch start and end (the feed's swipe settles after the finger lifts), and it keeps
 * the play clock for `sap:over` (seconds played, pauses left out).
 *
 * The same code ships as an ES module (`import { SAP } from '@sap/sdk'`) and as one classic script
 * (`bundle/sap-sdk.js`, `<script src="sap-sdk.js"></script>`, `window.SAP`), served from your own build:
 * the game origin's Content-Security-Policy allows scripts from that origin only.
 */
/** The SDK's version (semver). The protocol it speaks is the bridge of step 21 and step 34's ad hook. */
export declare const SDK_VERSION = "1.0.0";
/** `preview`: the card shows your game playing itself, silent, never scoring or ending. `play`: a real run. */
export type Mode = 'preview' | 'play';
/** What a game may grant for a rewarded ad the player watched at its game over (step 34). */
export type RewardKind = 'continue';
export declare const REWARD_KINDS: ReadonlyArray<RewardKind>;
/** The host messages the SDK handles (every host type of the bridge but `sap:game`, the engine's inline route). */
export declare const SDK_HOST_TYPES: ReadonlyArray<string>;
/**
 * The band at the top of the frame the feed may cover while a game plays (its live score sticker sits
 * at the top right of it), and the strip on the right edge the edge handle covers in handle mode.
 */
export declare const SAFE_AREA_TOP_PX = 64;
export declare const SAFE_AREA_HANDLE_PX = 48;
export interface ReadyOptions {
    /**
     * The input rule's one exception: true when the game needs a vertical swipe or drag. The feed then
     * runs it in handle mode (its scroll locked while the game plays, an edge handle to leave). Default
     * false: tap, hold, horizontal drag and tilt only, and every vertical swipe is the feed's.
     */
    needsVerticalInput?: boolean;
    /** What the game can grant for a rewarded ad at its game over (`['continue']`); default none. */
    rewards?: ReadonlyArray<RewardKind>;
    /**
     * `auto` (default): the SDK sends `first-frame` on the first animation frame after each start.
     * `manual`: call `SAP.firstFrame()` yourself once the first frame of the run is on screen (a game
     * that starts drawing later, after an async load).
     */
    firstFrame?: 'auto' | 'manual';
}
export interface OverOptions {
    /** Seconds played; default the SDK's own play clock (since the run started, pauses left out). */
    seconds?: number;
    /** Narrows the declared rewards for this game over (`[]`: nothing to continue). */
    rewards?: ReadonlyArray<RewardKind>;
}
/** Passed to `onMode` handlers: true when the host asked to play the same mode again (`sap:restart`). */
export interface StartInfo {
    restart: boolean;
}
/** Insets in CSS pixels from each edge of the game's frame that the feed may cover while the game plays. */
export interface SafeArea {
    top: number;
    right: number;
    bottom: number;
    left: number;
}
export type Unsubscribe = () => void;
export interface SapSdk {
    /** `'1.0.0'`. */
    readonly version: string;
    /** The mode the host last started (null before the first `sap:mode`). */
    readonly mode: Mode | null;
    /** True between `sap:pause` and `sap:resume`. */
    readonly paused: boolean;
    /** The host's sound setting (`sap:sound`); true until the host says otherwise. */
    readonly sound: boolean;
    /** True when the page runs in a frame (the feed, the checker); false when opened on its own (then `?mode=play|preview` starts a run by itself). */
    readonly framed: boolean;
    /** Tells the host the game can start: send it once the game is loaded and listening. */
    ready(options?: ReadyOptions): void;
    /** Called on every start: a new mode, or the same mode again (`info.restart`). Start the run (or the demo) here. */
    onMode(handler: (mode: Mode, info: StartInfo) => void): Unsubscribe;
    /** Hold everything still: no frames, no sound, no clock (the player is peeking at the next card). */
    onPause(handler: () => void): Unsubscribe;
    /** Go on where the game stopped. */
    onResume(handler: () => void): Unsubscribe;
    /** The player's Sound setting changed (on or off). */
    onSound(handler: (on: boolean) => void): Unsubscribe;
    /** The host granted a reward (the player watched a rewarded ad at the game over): continue the run. */
    onReward(handler: (reward: RewardKind) => void): Unsubscribe;
    /** The live score, on every change during a run (dropped in preview). */
    score(score: number): void;
    /** The run ended: the final score (dropped in preview). */
    over(score: number, options?: OverOptions): void;
    /** Any other event (`intro {mode, seconds}` for your title card, for example). */
    event(name: string, data?: unknown): void;
    /** The first frame of this start is on screen (with `ready({firstFrame: 'manual'})`; once per start). */
    firstFrame(): void;
    /**
     * After `over`: resolves with the reward when the host grants one (continue the run), or null once the
     * offer is gone (a new start). Resolves null at once when the game declared no rewards.
     */
    rewarded(): Promise<RewardKind | null>;
    /** Where the feed may cover the game while it plays: keep HUD text and buttons inside these insets. */
    safeArea(): SafeArea;
}
/** Where a message goes: the parent window (the feed). */
export interface MessageSink {
    postMessage(message: unknown, targetOrigin: string): void;
}
/** The part of `window` the SDK uses (tests hand in a fake). */
export interface SdkHost {
    readonly parent: MessageSink;
    addEventListener(type: string, listener: (event: Event) => void, options?: AddEventListenerOptions): void;
    requestAnimationFrame?(callback: (time: number) => void): number;
    readonly performance?: {
        now(): number;
    };
    readonly location?: {
        readonly search: string;
    };
    readonly document?: Document;
    getComputedStyle?(element: Element): CSSStyleDeclaration;
    setTimeout?(callback: () => void, ms?: number): unknown;
}
/** A host message the SDK acts on. */
export type SdkHostMessage = {
    type: 'sap:mode';
    mode: Mode;
} | {
    type: 'sap:pause';
} | {
    type: 'sap:resume';
} | {
    type: 'sap:restart';
} | {
    type: 'sap:sound';
    on: boolean;
} | {
    type: 'sap:reward';
    reward: RewardKind;
};
/** The host messages the SDK acts on, checked field by field (anything else is ignored unread). */
export declare function readHostMessage(value: unknown): SdkHostMessage | null;
/** A listener the SDK adds itself (its touch reports): marked so the checker does not count it as the game's own. */
export declare const SDK_LISTENER_MARK = "__sapSdk";
/**
 * Makes an SDK bound to a window. `window.SAP` (the one most games use) is made by this module on
 * load; call this only to bind another window (tests). Without a host (Node) the SDK does nothing.
 */
export declare function createSdk(host: SdkHost | undefined): SapSdk;
export declare const SAP: SapSdk;

declare global {
  interface Window {
    SAP: SapSdk;
  }
  var SAP: SapSdk;
}
