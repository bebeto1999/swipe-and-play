/**
 * Game feeds (Swipe & Play): the page around the game starts it, pauses it and takes its score.
 *
 * The feed loads the game held (no frames, no sound) and waits for `ready`; then it sends a mode:
 * `preview`, a silent self-playing demo that never scores or ends, or `play`, a real run that starts at
 * once (the feed's tap is the Play button, so no menus). Pause and resume come from the feed (the
 * player peeking at the next card). The game reports the live score on every change, `level` events
 * between levels and `over` once at the end of a run.
 *
 * A run ends without any code when the game goes to a results scene or shows a results screen named in
 * the feed settings (`results`), and also on the End the run action or a script's `game.feed.over()`.
 *
 * `FeedController` drives a running game (`FeedGame`, implemented by Game) from the feed's SDK
 * (`SapLike`, window.SAP from sap-sdk.js). The plain HTML export has no feed: the game starts by
 * itself with its own menus, `game.feed.mode` is null and the feed calls do nothing.
 */
import type { FeedStart, Project } from '../core/schema';

export type FeedMode = 'preview' | 'play';
export interface Insets { top: number; right: number; bottom: number; left: number }
export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** The part of the Swipe & Play SDK (`window.SAP`, sap-sdk.js 1.x) the engine uses. */
export interface SapLike {
  readonly sound?: boolean;
  ready(options?: { needsVerticalInput?: boolean; firstFrame?: 'auto' | 'manual' }): void;
  onMode(handler: (mode: FeedMode, info: { restart: boolean }) => void): unknown;
  onPause(handler: () => void): unknown;
  onResume(handler: () => void): unknown;
  onSound(handler: (on: boolean) => void): unknown;
  score(score: number): void;
  over(score: number, options?: { seconds?: number }): void;
  event(name: string, data?: unknown): void;
  firstFrame(): void;
  safeArea(): Insets;
}

/** What the controller needs from a running game (Game implements it; tests hand in a fake). */
export interface FeedGame {
  readonly project: Project;
  /** Holds everything still (no ticks, no drawing, no sound) or lets it run. */
  setHeld(on: boolean): void;
  setMuted(on: boolean): void;
  /** A fresh run: variables back to their first values, `start.set` applied, then the scene loads. */
  startFresh(start: FeedStart, mode: FeedMode): Promise<void>;
  getVar(name: string): unknown;
  /** Calls fn once the next frame has been drawn. */
  afterFrame(fn: () => void): void;
  /** Keeps the game's HUD inside these insets (where the feed draws its own things). */
  setInsets(insets: Insets): void;
  /** The stand-in player of a preview without a demo of its own: taps and sideways drags now and then. */
  setAutoplay(on: boolean): void;
  /** The run of this start has ended (never in a preview): its music fades out. */
  runOver?(): void;
}

/** The script API's view of the feed (`game.feed`). Every call does nothing outside a feed. */
export interface FeedApi {
  /** 'play' (a real run), 'preview' (the self-playing demo) or null (not in a feed: menus as usual). */
  readonly mode: FeedMode | null;
  /** The live score, when it is not simply the score variable. */
  score(n: number): void;
  /** A level of the run is done (the run goes on with the next one). */
  level(n: number, score?: number): void;
  /** The run is over (default score: the score variable). In a preview the demo starts again instead. */
  over(score?: number): void;
  event(name: string, data?: unknown): void;
}

/** The built-in variable holding the feed mode ('play', 'preview', or '' outside a feed), for "Show when" and rules. */
export const FEED_MODE_VAR = 'feedMode';

export const NO_FEED: FeedApi = { mode: null, score() {}, level() {}, over() {}, event() {} };

/** Where Play starts and where the preview runs (defaults: the start scene, with stand-in taps for the preview). */
export function feedStarts(project: Project): { play: FeedStart; preview: FeedStart & { autoplay: boolean } } {
  const f = project.settings.feed ?? {};
  const play: FeedStart = f.play?.scene ? f.play : { scene: project.start };
  const preview = f.preview?.scene ? f.preview : null;
  return {
    play,
    preview: preview
      ? { scene: preview.scene, set: preview.set, autoplay: preview.autoplay === 'taps' }
      : { scene: play.scene, set: play.set, autoplay: true },
  };
}

/** The variable reported as the live score: the feed setting, else `score` when the game has one. */
export function scoreVarOf(project: Project): string | null {
  const named = project.settings.feed?.score;
  if (named && project.variables.some((v) => v.name === named)) return named;
  return project.variables.some((v) => v.name === 'score') ? 'score' : null;
}

export function needsVerticalInput(project: Project): boolean {
  return project.settings.feed?.verticalInput === true;
}

/** Seconds between a level done and the next level of the run (the win effects play out). */
export const FEED_NEXT_LEVEL_DELAY = 0.8;

/** Whether a screen is one of the feed's results screens (settings.feed.results), by name or id. */
export function isResultsScreen(project: Project, ref: string): boolean {
  const names = project.settings.feed?.results?.screens ?? [];
  if (!names.length) return false;
  const sc = project.screens.find((s) => s.id === ref) ?? project.screens.find((s) => s.name === ref);
  return !!sc && names.some((n) => n === sc.name || n === sc.id);
}

/**
 * The scenes a round ends on (settings.feed.results.scenes), by name or id: the ones the project has.
 * For a game whose results are a scene of its own (menu, play, results), as every AI-made game is.
 */
export function resultsScenes(project: Project): Project['scenes'] {
  const names = project.settings.feed?.results?.scenes ?? [];
  if (!names.length) return [];
  return project.scenes.filter((s) => names.some((n) => n === s.name || n === s.id));
}

/** Whether a scene is one of the feed's results scenes (settings.feed.results.scenes), by name or id. */
export function isResultsScene(project: Project, ref: string): boolean {
  const names = project.settings.feed?.results?.scenes ?? [];
  if (!names.length) return false;
  const sc = project.scenes.find((s) => s.id === ref) ?? project.scenes.find((s) => s.name === ref);
  return !!sc && names.some((n) => n === sc.name || n === sc.id);
}

/** Seconds a preview's end screen stays before the demo starts again. */
export const PREVIEW_LOOP_DELAY_MS = 900;

export class FeedController implements FeedApi {
  mode: FeedMode | null = null;
  private waiting = true;
  private pausedByHost = false;
  private soundOn = true;
  private lastScore = Number.NaN;
  private ended = false;
  private token = 0;
  private explicitScore: number | null = null;
  /** feed.results.addUp: the score of the levels done so far, and the total held while the next level loads. */
  private banked = 0;
  private carried: number | null = null;
  private readonly addUp: boolean;
  private readonly starts: ReturnType<typeof feedStarts>;
  private readonly scoreVar: string | null;

  constructor(private game: FeedGame, private host: SapLike, private timers: { setTimeout: (fn: () => void, ms: number) => unknown } = globalThis) {
    this.starts = feedStarts(game.project);
    this.scoreVar = scoreVarOf(game.project);
    this.addUp = game.project.settings.feed?.results?.addUp === true;
  }

  /** Once the game is loaded and held: listen to the feed and say ready. */
  attach() {
    this.host.onMode((mode) => { void this.start(mode); });
    this.host.onPause(() => { this.pausedByHost = true; this.apply(); });
    this.host.onResume(() => { this.pausedByHost = false; this.apply(); });
    this.host.onSound((on) => { this.soundOn = on; this.apply(); });
    if (this.host.sound === false) this.soundOn = false;
    this.apply();
    this.host.ready({ needsVerticalInput: needsVerticalInput(this.game.project), firstFrame: 'manual' });
  }

  get held() { return this.waiting || this.pausedByHost; }

  private apply() {
    this.game.setHeld(this.held);
    this.game.setMuted(this.mode !== 'play' || !this.soundOn);
  }

  /** A new start from the feed: the run (or the demo) from scratch. */
  async start(mode: FeedMode): Promise<void> {
    const token = ++this.token;
    this.mode = mode;
    this.waiting = true;
    this.ended = false;
    this.lastScore = Number.NaN;
    this.explicitScore = null;
    this.banked = 0; this.carried = null;
    this.game.setAutoplay(false);
    this.apply();
    const s = mode === 'play' ? this.starts.play : this.starts.preview;
    await this.game.startFresh(s, mode);
    if (token !== this.token) return;
    this.game.setInsets(this.host.safeArea());
    this.game.setAutoplay(mode === 'preview' && this.starts.preview.autoplay);
    this.waiting = false;
    this.apply();
    this.game.afterFrame(() => { if (token === this.token) this.host.firstFrame(); });
  }

  /** Called by the game every frame it runs: reports the score when it changed. */
  tick() {
    if (this.mode !== 'play' || this.ended || this.held) return;
    const s = this.currentScore();
    if (s !== null && s !== this.lastScore) { this.lastScore = s; this.host.score(s); }
  }

  private currentScore(): number | null {
    if (this.carried !== null) return this.carried;
    const raw = this.explicitScore ?? (this.scoreVar ? Number(this.game.getVar(this.scoreVar)) : Number.NaN);
    return Number.isFinite(raw) ? Math.max(0, raw) + this.banked : null;
  }

  /** The run of this start is over (`over` came): nothing more is reported until the feed starts again. */
  get runEnded() { return this.ended; }

  /** The next level of the run has started (its scene loaded): the score so far carries over (addUp). */
  nextLevel() {
    if (this.carried === null) return;
    this.banked = this.carried;
    this.carried = null;
    this.explicitScore = null;
  }

  // ---------- FeedApi (game.feed) ----------

  score(n: number) {
    if (!Number.isFinite(n)) return;
    this.explicitScore = n;
    this.tick();
  }

  level(n: number, score?: number) {
    if (this.mode !== 'play' || this.ended) return;
    if (score !== undefined) this.score(score);
    const total = this.currentScore() ?? 0;
    this.host.event('level', { n, score: total });
    // The level's own score starts again with the next one: hold the total until that level is running.
    if (this.addUp) this.carried = total;
  }

  /**
   * The run is over. Once per start: a second call in the same run (a script's `game.feed.over()` and
   * then the results scene or screen, or the other way round) does nothing, so the feed gets one `over`.
   */
  over(score?: number) {
    if (this.ended || this.mode === null) return;
    this.ended = true;
    if (this.mode === 'preview') {
      // A preview never ends: the demo quietly starts again.
      const token = this.token;
      this.timers.setTimeout(() => { if (token === this.token && this.mode === 'preview') void this.start('preview'); }, PREVIEW_LOOP_DELAY_MS);
      return;
    }
    if (score !== undefined && Number.isFinite(score)) this.explicitScore = score;
    const s = Math.max(this.currentScore() ?? 0, Number.isFinite(this.lastScore) ? this.lastScore : 0);
    if (s !== this.lastScore) { this.lastScore = s; this.host.score(s); }
    this.game.runOver?.();
    this.host.over(s);
  }

  event(name: string, data?: unknown) {
    if (this.mode === null) return;
    this.host.event(name, data);
  }
}

/** A feed handle for scripts that also works before the controller exists (or without one). */
export function feedApiOf(get: () => FeedController | null, mode: () => FeedMode | null = () => get()?.mode ?? null): FeedApi {
  return {
    get mode() { return mode(); },
    score: (n) => get()?.score(n),
    level: (n, s) => get()?.level(n, s),
    over: (s) => get()?.over(s),
    event: (name, data) => get()?.event(name, data),
  };
}
