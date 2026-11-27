import type { Game, TemplateManifest } from '@sap/templates';
import type { HitBox, HitTarget, Mode, RewardKind } from './bridge';

/**
 * What the input layer hands a template. Only the kinds the manifest lists arrive; a vertical
 * gesture never does (the feed owns it). Coordinates are CSS pixels inside the canvas.
 */
export type GameInput =
  | { kind: 'tap'; x: number; y: number }
  | { kind: 'hold'; phase: 'start' | 'end'; x: number; y: number; ms: number }
  | { kind: 'hdrag'; phase: 'start' | 'move' | 'end'; x: number; y: number; dx: number; total: number }
  | { kind: 'tilt'; x: number; y: number };

export interface TemplateContext {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  /** Live canvas size in CSS pixels. */
  size(): { w: number; h: number };
  game: Game;
  manifest: TemplateManifest;
  /** Typed access to the game's params and texts (defaults are already filled in). */
  num(id: string): number;
  bool(id: string): boolean;
  choice(id: string): string;
  text(id: string): string;
  emit: {
    score(score: number): void;
    /**
     * The run ended. `how.won` (the fix after v2.0 step 25) says it was won (a finish, every level cleared): a card host shows
     * the result and says so on its sticker, since the template draws no end toast there (`hostResult`). Optional.
     */
    over(score: number, how?: { won?: boolean }): void;
    event(name: string, data?: unknown): void;
  };
  assets: {
    /** Resolves to null when the slot is empty or the picture fails to load; never throws. */
    image(slot: string): Promise<HTMLImageElement | null>;
  };
  /**
   * Sound effects (step 19): asks for a sound slot's sound. The Player decides whether it is heard
   * (play mode only, after the Play tap, not muted, the file loaded); a template just names the
   * moment. Optional so hand-made contexts (tests, editors) may leave it out: call it as
   * `ctx.sound?.play('hit')`.
   */
  sound?: {
    play(slot: string, options?: { delay?: number }): void;
    /**
     * v1.2 step 4: a rule card's sound style (`sounds`: one of the library's sound looks): the game's sounds
     * play in that look from now on, where the library has it (the loader adds those files); '' goes back to
     * the game's own. Optional like `play`.
     */
    style?(look: string): void;
  };
  /**
   * Whether this run opens on the title card (step 22): true for a run the host started, false for a
   * preview's silent loop (the Player restarts a finished preview by itself; its title card showed
   * once, and a looping card would cover the gameplay every few seconds). Optional for hand-made
   * contexts: absent means true.
   */
  intro?(): boolean;
  /**
   * The fix after v2.0 step 25: the host shows the result (the feed card's result sticker; the player page's `?host=card`), so
   * a template draws no game-over toast ("Game over", "Finish!", "Out of lives", "Cleared!", "Out of shots", "Time!", "All
   * cleared!"), only its dim. Absent or false (Lite's preview, the clip recorder, the dev page): the toast, as before.
   */
  hostResult?: boolean;
}

export interface TemplateInstance {
  /** (Re)start from the first level. Preview mode plays itself and must never need input. */
  start(mode: Mode): void;
  /** Advance by `dt` seconds (capped by the player) and draw one frame. `t` is seconds since start. */
  tick(dt: number, t: number): void;
  input?(event: GameInput): void;
  destroy?(): void;
  /** A flat snapshot of the game's state for tests and the editor's debug panel (and the player page's `?debug=1` hook). */
  inspect?(): Record<string, number | boolean | string>;
  /**
   * Step 34, the ad hook: the rewards this game over can still take (the run just ended; `continue` after a
   * crash, none after a finish). Asked once per game over in play mode; absent means the template's
   * declared `rewards`.
   */
  rewards?(): RewardKind[];
  /**
   * Step 34: grants a reward the player watched an ad for, at a game over: `continue` puts the run back on
   * its feet where it ended (score and clock kept) and returns true; false when it cannot (the Player then
   * stays over). Called by the Player only.
   */
  reward?(kind: RewardKind): boolean;
  /**
   * v1.2 step 4, the editor's scrubbing preview (`Player.seek`): advance by `dt` WITHOUT drawing (`tick` is
   * this plus the frame). The Player fast-forwards a run with it; absent, it ticks (and draws) instead.
   */
  step?(dt: number, t: number): void;
  /**
   * v1.2 step 4: while a seek fast-forwards, nothing ends the run (no crash, fall or lost life), so the run
   * reaches the point the creator asked for even where the demo player would stumble; false again after.
   */
  ghost?(on: boolean): void;
  /** v1.2 step 4, "play from here": the demo player stops and the player's own inputs drive the run from now on. */
  handOver?(): void;
  /**
   * v1.2 step 5, the editor's tap to edit (`sap:hit`): the manifest's part drawn at (`x`, `y`) on the last frame
   * (an image slot, a scene part, the title, a question or scene of the content) and the box it was drawn in, or
   * null. Reads the frame's state only: it changes nothing in the run (templates record what they draw in a
   * `HitMap`, `templates/shared.ts`).
   */
  hitTest?(x: number, y: number): { target: HitTarget; box: HitBox } | null;
  /**
   * v2.0 step 2 (`credit0`), the editor's callouts (`sap:parts`): every part the last frame drew with its box, bottom
   * to top in drawing order (the whole `HitMap`). Read-only like `hitTest`: nothing in the run changes.
   */
  parts?(): Array<{ target: HitTarget; box: HitBox }>;
}

/** A template implementation: the code behind one manifest id. Added by the team, never by creators. */
export interface Template {
  id: string;
  create(ctx: TemplateContext): TemplateInstance;
  /**
   * Step 34: what the template can grant for a rewarded ad (the Player declares it in `sap:ready`, so the
   * host may offer "Continue" at a game over). Absent: none.
   */
  rewards?: readonly RewardKind[];
}
