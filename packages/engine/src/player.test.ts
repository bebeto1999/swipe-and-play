import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { MANIFESTS, getManifest, randomGame } from '@sap/templates';
import { describe, expect, it, vi } from 'vitest';
import type { GameMessage } from './bridge';
import { resolveGame } from './loader';
import { getTemplate } from './templates/index';
import { TITLE_CARD_SECONDS, titleCard } from './templates/shared';
import { Player, type PlayerOptions } from './player';
import type { GameInput, Template, TemplateContext } from './template';

/** A frame clock the test advances by hand. */
function clock() {
  const queue = new Map<number, (t: number) => void>();
  let id = 0;
  let t = 0;
  return {
    raf: (cb: (t: number) => void) => {
      id += 1;
      queue.set(id, cb);
      return id;
    },
    caf: (handle: number) => void queue.delete(handle),
    /** Run `n` frames of `ms` each. */
    frames(n: number, ms = 16) {
      for (let i = 0; i < n; i += 1) {
        t += ms;
        const pending = [...queue.entries()];
        queue.clear();
        for (const [, cb] of pending) cb(t);
      }
    },
    get pending() {
      return queue.size;
    },
  };
}

function setup(templateId = 'tap-timing', template?: Template, extra: Partial<PlayerOptions> = {}) {
  const manifest = getManifest(templateId);
  const impl = template ?? getTemplate(templateId);
  if (!manifest || !impl) throw new Error(templateId);
  const game = randomGame(manifest, 3);
  const canvas = document.createElement('canvas');
  const sent: GameMessage[] = [];
  const c = clock();
  const player = new Player({ canvas, game, manifest, template: impl, send: (m) => sent.push(m), raf: c.raf, caf: c.caf, devicePixelRatio: 2, ...extra });
  return { player, sent, c, canvas, game };
}

function press(canvas: HTMLCanvasElement, type: string, x = 100, y = 300) {
  const e = new MouseEvent(type, { clientX: x, clientY: y });
  Object.defineProperty(e, 'isPrimary', { value: true });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  canvas.dispatchEvent(e);
}

describe('Player', () => {
  it('reports ready at once, with no need for vertical input', () => {
    const { player, sent, canvas } = setup();
    expect(sent).toEqual([{ type: 'sap:ready', needsVerticalInput: false }]);
    expect(player.state).toBe('ready');
    expect(canvas.width).toBe(720);
    expect(canvas.style.touchAction).toBe('pan-y pinch-zoom');
  });

  it('forwards a game JSON’s handleMode as needsVerticalInput, and nothing else changes', () => {
    const manifest = getManifest('flick');
    const template = getTemplate('flick');
    if (!manifest || !template) throw new Error('flick');
    const game = { ...randomGame(manifest, 5), handleMode: true };
    const sent: GameMessage[] = [];
    const c = clock();
    new Player({ canvas: document.createElement('canvas'), game, manifest, template, send: (m) => sent.push(m), raf: c.raf, caf: c.caf, devicePixelRatio: 1 });
    expect(sent).toEqual([{ type: 'sap:ready', needsVerticalInput: true }]);
  });

  it('runs the loop while playing, holds it while paused, and reports score and over', () => {
    const ticks: number[] = [];
    const fake: Template = {
      id: 'tap-timing',
      create(ctx) {
        let n = 0;
        return {
          start: () => void (n = 0),
          tick: (dt) => {
            ticks.push(dt);
            n += 1;
            if (n === 3) ctx.emit.score(10);
            if (n === 5) ctx.emit.over(10);
          },
        };
      },
    };
    const { player, sent, c } = setup('tap-timing', fake);
    const states: string[] = [];
    player.onChange((s) => states.push(s));
    player.start('play');
    expect(player.state).toBe('playing');
    c.frames(2);
    expect(ticks).toEqual([0, 0.016]);
    player.pause();
    expect(c.pending).toBe(0);
    c.frames(3);
    expect(ticks).toHaveLength(2);
    player.resume();
    c.frames(1);
    expect(ticks[2]).toBe(0);
    expect(sent.at(-1)).toEqual({ type: 'sap:score', score: 10 });
    c.frames(2);
    expect(player.state).toBe('over');
    expect(sent.at(-1)).toMatchObject({ type: 'sap:over', score: 10 });
    expect(c.pending).toBe(0);
    expect(states).toEqual(['playing', 'paused', 'playing', 'over']);
    player.restart();
    expect(player.state).toBe('playing');
    expect(player.score).toBe(0);
  });

  it('declares its rewards and grants a continue at a game over (step 34, the ad hook)', () => {
    let ended = false;
    let granted = 0;
    const fake: Template = {
      id: 'runner',
      rewards: ['continue'],
      create(ctx) {
        let n = 0;
        return {
          start: () => {
            n = 0;
            ended = false;
          },
          tick: () => {
            n += 1;
            if (n === 3 || n === 4) ended = true;
            if (ended) ctx.emit.over(n);
          },
          rewards: () => (granted === 0 ? ['continue'] : []),
          reward: (kind) => {
            if (kind !== 'continue' || !ended || granted > 0) return false;
            ended = false;
            granted += 1;
            return true;
          },
          inspect: () => ({ n, granted }),
        };
      },
    };
    const { player, sent, c } = setup('runner', fake);
    expect(sent[0]).toEqual({ type: 'sap:ready', needsVerticalInput: false, rewards: ['continue'] });
    expect(player.reward('continue'), 'not before a game over').toBe(false);
    player.start('play');
    c.frames(3);
    expect(player.state).toBe('over');
    expect(sent.at(-1)).toEqual({ type: 'sap:over', score: 3, seconds: 0, rewards: ['continue'] });
    const clockAtOver = player.seconds;
    expect(player.reward('continue')).toBe(true);
    expect(player.state).toBe('playing');
    expect(sent.at(-1)).toEqual({ type: 'sap:event', name: 'reward', data: { reward: 'continue' } });
    expect(c.pending, 'the loop runs again').toBe(1);
    expect(player.inspect()).toEqual({ n: 3, granted: 1 });
    // The run goes on from where it was (score and clock kept, no new first-frame), and its next end is a new over, with nothing left to grant.
    c.frames(1);
    expect(player.seconds).toBeGreaterThanOrEqual(clockAtOver);
    expect(sent.filter((m) => m.type === 'sap:event' && m.name === 'first-frame')).toHaveLength(1);
    expect(player.state).toBe('over');
    expect(sent.at(-1)).toMatchObject({ type: 'sap:over', score: 4, rewards: [] });
    expect(player.reward('continue'), 'the instance refuses a second one').toBe(false);
    expect(player.state).toBe('over');
  });

  it('never grants a reward the template did not declare, nor in preview', () => {
    const { player, sent, c } = setup('tap-timing', { id: 'tap-timing', create: (ctx) => ({ start: () => undefined, tick: () => ctx.emit.over(1), reward: () => true }) });
    expect(sent[0]).toEqual({ type: 'sap:ready', needsVerticalInput: false });
    player.start('play');
    c.frames(1);
    expect(player.state).toBe('over');
    expect(sent.find((m) => m.type === 'sap:over'), 'no rewards field at all').toEqual({ type: 'sap:over', score: 1, seconds: 0 });
    expect(player.reward('continue')).toBe(false);
    expect(player.state).toBe('over');
    expect(setup('runner').sent[0], 'the real runner declares its continue').toEqual({ type: 'sap:ready', needsVerticalInput: false, rewards: ['continue'] });
  });

  it('announces the first frame of every run once, with its mode, and lets an observer count frames', () => {
    const frames: number[] = [];
    const fake: Template = { id: 'runner', create: () => ({ start: () => undefined, tick: () => undefined }) };
    const { player, sent, c } = setup('runner', fake, { onFrame: (t) => frames.push(t) });
    const firstFrames = () => sent.filter((m) => m.type === 'sap:event' && m.name === 'first-frame');
    expect(firstFrames()).toEqual([]);
    player.start('preview');
    expect(firstFrames(), 'not before a frame is drawn').toEqual([]);
    c.frames(1);
    expect(firstFrames()).toEqual([{ type: 'sap:event', name: 'first-frame', data: { mode: 'preview' } }]);
    c.frames(5);
    expect(firstFrames()).toHaveLength(1);
    expect(frames).toHaveLength(6);
    player.pause();
    c.frames(2);
    player.resume();
    c.frames(1);
    expect(firstFrames(), 'a pause is not a new run').toHaveLength(1);
    player.start('play');
    c.frames(1);
    expect(firstFrames().at(-1)).toEqual({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } });
    expect(firstFrames()).toHaveLength(2);
  });

  it('opens every run on the title card and says so (step 22); a preview’s silent loop shows none', () => {
    let over: ((score: number) => void) | null = null;
    let intro: (() => boolean) | undefined;
    const fake: Template = {
      id: 'runner',
      create: (ctx) => {
        over = (score) => ctx.emit.over(score);
        intro = () => ctx.intro?.() ?? true;
        return { start: () => undefined, tick: () => undefined };
      },
    };
    const { player, sent, c } = setup('runner', fake);
    const intros = () => sent.filter((m) => m.type === 'sap:event' && m.name === 'intro');
    player.start('preview');
    expect(intro?.()).toBe(true);
    expect(intros(), 'not before a frame is drawn').toEqual([]);
    c.frames(1);
    expect(intros()).toEqual([{ type: 'sap:event', name: 'intro', data: { mode: 'preview', seconds: TITLE_CARD_SECONDS } }]);
    c.frames(3);
    over!(4);
    expect(intro?.(), 'the loop draws no title card').toBe(false);
    c.frames(3);
    expect(intros(), 'and announces none').toHaveLength(1);
    expect(sent.filter((m) => m.type === 'sap:event' && m.name === 'first-frame'), 'a loop is not a new run').toHaveLength(1);
    expect(sent.some((m) => m.type === 'sap:over')).toBe(false);
    player.start('play');
    expect(intro?.(), 'a run the host starts opens on it again').toBe(true);
    c.frames(1);
    expect(intros().at(-1)).toEqual({ type: 'sap:event', name: 'intro', data: { mode: 'play', seconds: TITLE_CARD_SECONDS } });
    expect(intros()).toHaveLength(2);
  });

  it('draws the title card only while the run’s intro is on', () => {
    const fills: string[] = [];
    const g = { save() {}, restore() {}, fillText: (value: string) => fills.push(value), beginPath() {}, moveTo() {}, lineTo() {}, arcTo() {}, closePath() {}, fill() {}, rect() {}, roundRect() {}, measureText: () => ({ width: 10 }) } as unknown as CanvasRenderingContext2D;
    const ctx = (on: boolean | undefined) => ({ g, size: () => ({ w: 400, h: 800 }), ...(on === undefined ? {} : { intro: () => on }) }) as unknown as TemplateContext;
    titleCard(ctx(undefined), 'Moon Hop', 1, true);
    expect(fills, 'a hand-made context without intro()').toContain('Moon Hop');
    fills.length = 0;
    titleCard(ctx(true), 'Moon Hop', 1, true);
    expect(fills).toContain('Moon Hop');
    fills.length = 0;
    titleCard(ctx(false), 'Moon Hop', 1, true);
    titleCard(ctx(true), 'Moon Hop', TITLE_CARD_SECONDS + 0.1, true);
    expect(fills).toEqual([]);
  });

  it('caps a long frame so a background tab does not teleport the game', () => {
    const dts: number[] = [];
    const fake: Template = { id: 'runner', create: () => ({ start: () => undefined, tick: (dt) => dts.push(dt) }) };
    const { player, c } = setup('runner', fake);
    player.start('play');
    c.frames(1, 16);
    c.frames(1, 5000);
    expect(dts[1]).toBe(0.05);
  });

  it('loops a preview quietly and ignores input in it', () => {
    const inputs: unknown[] = [];
    const fake: Template = {
      id: 'flick',
      create(ctx) {
        return { start: () => undefined, tick: () => ctx.emit.over(4), input: (e) => inputs.push(e) };
      },
    };
    const { player, sent, c, canvas } = setup('flick', fake);
    player.start('preview');
    c.frames(3);
    expect(player.state).toBe('playing');
    expect(sent.filter((m) => m.type === 'sap:over')).toHaveLength(0);
    press(canvas, 'pointerdown');
    press(canvas, 'pointermove', 160, 300);
    press(canvas, 'pointerup', 160, 300);
    expect(inputs).toEqual([]);
  });

  it('lets an observer see every input before the playing-state gate', () => {
    const delivered: GameInput[] = [];
    const observed: GameInput[] = [];
    const fake: Template = {
      id: 'flick',
      create: () => ({ start: () => undefined, tick: () => undefined, input: (e) => delivered.push(e) }),
    };
    const { player, canvas } = setup('flick', fake, { onInput: (e) => observed.push(e) });
    const drag = () => {
      press(canvas, 'pointerdown');
      press(canvas, 'pointermove', 160, 300);
      press(canvas, 'pointerup', 160, 300);
    };
    drag();
    expect(delivered).toEqual([]);
    expect(observed.map((e) => `${e.kind}:${'phase' in e ? e.phase : ''}`)).toEqual(['hdrag:start', 'hdrag:end']);
    player.start('play');
    drag();
    expect(delivered).toHaveLength(2);
    expect(observed).toHaveLength(4);
  });

  it('gives templates typed params, texts and tolerant image loading', async () => {
    let seen: Record<string, unknown> = {};
    const fake: Template = {
      id: 'tap-timing',
      create(ctx) {
        seen = { bpm: ctx.num('bpm'), mirror: ctx.bool('mirror'), beat: ctx.choice('beat'), cheer: ctx.text('cheer'), none: ctx.num('nope') };
        void ctx.assets.image('hero').then((img) => (seen.hero = img));
        void ctx.assets.image('backdrop').then((img) => (seen.backdrop = img));
        return { start: () => undefined, tick: () => undefined };
      },
    };
    const manifest = getManifest('tap-timing');
    if (!manifest) throw new Error('manifest');
    const game = randomGame(manifest, 3, { overrides: { params: { bpm: 120, beat: 'ring' }, texts: { title: 'T' }, assets: { hero: '/x.svg', target: '/y.svg', hit: '/h.wav' } } });
    const loaded = resolveGame(game);
    const loadImage = vi.fn(async (url: string) => (url === '/x.svg' ? ({ src: url } as HTMLImageElement) : null));
    new Player({ canvas: document.createElement('canvas'), game: loaded.game, manifest, template: fake, loadImage });
    await Promise.resolve();
    await Promise.resolve();
    expect(seen).toMatchObject({ bpm: 120, mirror: false, beat: 'ring', cheer: 'Nice!', none: 0, hero: { src: '/x.svg' }, backdrop: null });
    expect(loadImage).toHaveBeenCalledTimes(1);
  });
});

describe('first-party templates', () => {
  it('exist for every manifest and run 600 frames in play and preview without throwing', () => {
    for (const manifest of MANIFESTS) {
      const template = getTemplate(manifest.id);
      expect(template, manifest.id).toBeDefined();
      for (const mode of ['play', 'preview'] as const) {
        const { player, c, canvas, sent } = setup(manifest.id, template);
        player.start(mode);
        c.frames(600);
        expect(['playing', 'over']).toContain(player.state);
        press(canvas, 'pointerdown');
        press(canvas, 'pointerup');
        c.frames(10);
        if (mode === 'preview') {
          expect(player.state, `${manifest.id} preview keeps playing`).toBe('playing');
          expect(sent.filter((m) => m.type === 'sap:score' || m.type === 'sap:over'), `${manifest.id} preview is silent`).toEqual([]);
        }
        player.destroy();
      }
    }
  });
});

describe('dev games', () => {
  it('in apps/games/public/dev validate, except broken.json', () => {
    const dir = join(__dirname, '../../../apps/games/public/dev');
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThanOrEqual(MANIFESTS.length + 1);
    for (const file of files) {
      const json: unknown = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      if (file === 'broken.json') expect(() => resolveGame(json)).toThrow();
      else expect(() => resolveGame(json), file).not.toThrow();
    }
  });
});

describe('Player: the editor’s Edit mode (v1.2 step 5)', () => {
  it('setPace slows the run’s clock (kept across restarts); 1 is the clock as always; out-of-range rates are clamped', () => {
    const { player, c } = setup('runner');
    player.start('preview');
    c.frames(31, 16);
    const full = player.seconds;
    expect(full).toBeCloseTo(0.48, 5);
    player.setPace(0.4);
    player.restart();
    c.frames(31, 16);
    expect(player.seconds).toBeCloseTo(full * 0.4, 5);
    player.setPace(5);
    expect(player.currentPace).toBe(1);
    player.setPace(0);
    expect(player.currentPace).toBeCloseTo(0.05, 9);
    player.setPace(Number.NaN);
    expect(player.currentPace).toBe(1);
  });

  it('hitTest asks the template what its last frame drew there and sends nothing', () => {
    const { player, c, sent } = setup('runner');
    player.start('preview');
    c.frames(10);
    const before = sent.length;
    expect(player.hitTest(180, 10)?.target).toEqual({ kind: 'part', id: 'sky' });
    expect(player.hitTest(-1, 10)).toBeNull();
    expect(player.hitTest(Number.NaN, 10)).toBeNull();
    expect(sent.length).toBe(before);
  });

  it('a template without a hit test answers nothing', () => {
    const plain: Template = { id: 'tap-timing', create: () => ({ start: () => undefined, tick: () => undefined }) };
    const { player, c } = setup('tap-timing', plain);
    player.start('preview');
    c.frames(2);
    expect(player.hitTest(10, 10)).toBeNull();
    expect(player.parts()).toEqual([]);
  });

  it('parts() lists every part the last frame drew, bottom to top, and sends nothing (v2.0 step 2)', () => {
    const { player, c, sent } = setup('runner');
    player.start('preview');
    c.frames(10);
    const before = sent.length;
    const parts = player.parts();
    expect(parts[0]?.target).toEqual({ kind: 'part', id: 'sky' });
    expect(parts.some((p) => p.target.kind === 'slot' && p.target.id === 'runner')).toBe(true);
    for (const part of parts) expect(part.box.w).toBeGreaterThan(0);
    // The same record the hit test reads: the part on top at a point is the last listed one holding it.
    const at = player.hitTest(180, 10);
    expect(at?.target).toEqual(parts.filter((p) => p.box.x <= 180 && 180 <= p.box.x + p.box.w && p.box.y <= 10 && 10 <= p.box.y + p.box.h).at(-1)?.target);
    expect(sent.length).toBe(before);
  });
});
