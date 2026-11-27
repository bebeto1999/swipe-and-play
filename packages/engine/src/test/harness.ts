import { getManifest, randomGame, validateGame, type Game } from '@sap/templates';
import type { GameInput, Template, TemplateContext, TemplateInstance } from '../template';

/**
 * Runs one template outside the Player: a fixed-size canvas (jsdom, stubbed 2D context), a game
 * built from `randomGame` plus overrides with the manifest's defaults filled in, collectors for
 * score and over, and synthetic inputs fed straight to the instance. Frames are 1/60 s. In
 * preview mode an `over` restarts the template, as the Player does; in play mode it ends the run.
 */
export interface Harness {
  instance: TemplateInstance;
  game: Game;
  scores: number[];
  overs: number[];
  /** The fix after v2.0 step 25: each over's `won` (the template's own verdict), in order. */
  wins: boolean[];
  events: Array<{ name: string; data: unknown }>;
  /** Sound slots the template asked to play (step 19), in order; nothing once the run ended. */
  sounds: string[];
  /** Seconds of game time since the last start. */
  t: number;
  start(mode: 'play' | 'preview'): void;
  /** Advances `n` frames of `dt` seconds (default 1/60), stopping early when the game is over. */
  frames(n: number, dt?: number): void;
  /** Advances until `seconds` of game time have passed or the game is over. */
  until(seconds: number): void;
  input(event: GameInput): void;
  inspect(): Record<string, number | boolean | string>;
  /** Step 34: grants a rewarded ad's reward at a game over, as the Player does on `sap:reward`; the run goes on when the template takes it. */
  reward(kind: 'continue'): boolean;
  readonly over: boolean;
  readonly score: number;
}

export interface HarnessOptions {
  seed?: number;
  overrides?: Partial<Game>;
  size?: { w: number; h: number };
  /** Images to hand out per slot; a missing slot resolves null (the stand-in path). */
  images?: Record<string, HTMLImageElement>;
  /** Collects every canvas method call (name and arguments) the template makes, to check what it draws. */
  calls?: Array<{ name: string; args: unknown[] }>;
  /** v1.2 step 3: with `calls`, property writes too (`fillStyle`, `globalAlpha`...) as `{name: '=<key>', args: [value]}`. */
  writes?: boolean;
  /** The fix after v2.0 step 25: the host shows the result (`TemplateContext.hostResult`): no end toast. */
  hostResult?: boolean;
}

export function harness(template: Template, options: HarnessOptions = {}): Harness {
  const manifest = getManifest(template.id);
  if (!manifest) throw new Error(`no manifest for ${template.id}`);
  const draft = randomGame(manifest, options.seed ?? 3, { overrides: options.overrides });
  const checked = validateGame(manifest, draft);
  if (!checked.ok) throw new Error(`harness game invalid: ${JSON.stringify(checked.issues)}`);
  const game = checked.value;
  const size = options.size ?? { w: 360, h: 640 };
  const canvas = document.createElement('canvas');
  const raw = canvas.getContext('2d');
  if (!raw) throw new Error('no 2D context');
  const calls = options.calls;
  const g: CanvasRenderingContext2D = calls
    ? new Proxy(raw, {
        get(target, key) {
          const value = Reflect.get(target, key) as unknown;
          if (typeof value !== 'function') return value;
          return (...args: unknown[]) => {
            calls.push({ name: String(key), args });
            return (value as (...a: unknown[]) => unknown).apply(target, args);
          };
        },
        set: (target, key, value) => {
          if (options.writes) calls.push({ name: `=${String(key)}`, args: [value] });
          return Reflect.set(target, key, value);
        },
      })
    : raw;
  const scores: number[] = [];
  const overs: number[] = [];
  const wins: boolean[] = [];
  const events: Array<{ name: string; data: unknown }> = [];
  const sounds: string[] = [];
  let mode: 'play' | 'preview' = 'play';
  let ended = false;
  let t = 0;
  let instance: TemplateInstance | null = null;
  const ctx: TemplateContext = {
    canvas,
    g,
    size: () => size,
    game,
    manifest,
    num: (id) => {
      const v = game.params[id];
      return typeof v === 'number' ? v : 0;
    },
    bool: (id) => game.params[id] === true,
    choice: (id) => {
      const v = game.params[id];
      return typeof v === 'string' ? v : '';
    },
    text: (id) => game.texts[id] ?? '',
    emit: {
      score: (s) => {
        if (!ended) scores.push(s);
      },
      over: (s, how) => {
        if (ended) return;
        overs.push(s);
        wins.push(how?.won === true);
        if (mode === 'preview') {
          t = 0;
          instance?.start('preview');
        } else ended = true;
      },
      event: (name, data) => events.push({ name, data }),
    },
    assets: { image: (slot) => Promise.resolve(options.images?.[slot] ?? null) },
    sound: {
      play: (slot) => {
        if (!ended) sounds.push(slot);
      },
    },
    hostResult: options.hostResult,
  };
  const made = template.create(ctx);
  instance = made;
  const frames = (n: number, dt = 1 / 60) => {
    for (let i = 0; i < n && !ended; i += 1) {
      t += dt;
      made.tick(dt, t);
    }
  };
  return {
    instance: made,
    game,
    scores,
    overs,
    wins,
    events,
    sounds,
    get t() {
      return t;
    },
    start(m) {
      mode = m;
      ended = false;
      t = 0;
      made.start(m);
    },
    frames,
    until(seconds) {
      while (t < seconds && !ended) frames(1);
    },
    input(event) {
      if (!ended) made.input?.(event);
    },
    inspect: () => made.inspect?.() ?? {},
    reward(kind) {
      if (!ended || mode !== 'play' || made.reward?.(kind) !== true) return false;
      ended = false;
      return true;
    },
    get over() {
      return ended;
    },
    get score() {
      return scores[scores.length - 1] ?? 0;
    },
  };
}

/** A harness already started in `mode`. */
export function run(template: Template, mode: 'play' | 'preview', options: HarnessOptions = {}): Harness {
  const h = harness(template, options);
  h.start(mode);
  return h;
}

export const tap = (x = 180, y = 380): GameInput => ({ kind: 'tap', x, y });
export const hold = (phase: 'start' | 'end', ms = 0): GameInput => ({ kind: 'hold', phase, x: 180, y: 380, ms });
export const drag = (phase: 'start' | 'move' | 'end', total: number): GameInput => ({ kind: 'hdrag', phase, x: 180 + total, y: 380, dx: 0, total });
