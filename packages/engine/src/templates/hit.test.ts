import { hitKey, type HitTarget } from '@sap/shared';
import { getManifest, type Game } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { harness, type Harness } from '../test/harness';
import type { Template } from '../template';
import { HIT_MIN, hitMap } from './shared';
import { flick, quiz, runner, story, tapTiming } from './index';

/**
 * v1.2 step 5 (`credit0`): the editor's tap to edit asks the template what its last frame drew where
 * (`TemplateInstance.hitTest`, `sap:hit`). Per template: each part the manifest names answers for a point on it
 * (found by a scan of the canvas, then asked again at its box's middle), the box holds the point, a point off
 * the canvas answers nothing, and asking changes nothing in the run.
 */
const SIZE = { w: 360, h: 640 };
const img = { width: 128, height: 128 } as HTMLImageElement;
const settle = async () => {
  for (let i = 0; i < 3; i += 1) await Promise.resolve();
};

function run(template: Template, overrides: Partial<Game>, images: Record<string, HTMLImageElement> = {}): Harness {
  const h = harness(template, { seed: 5, overrides, size: SIZE, images });
  h.start('preview');
  return h;
}

/** Every part answered over the canvas (8 px grid), each with a point that answers it. */
function scan(h: Harness, step = 8): Map<string, { x: number; y: number; target: HitTarget }> {
  const found = new Map<string, { x: number; y: number; target: HitTarget }>();
  for (let y = 2; y < SIZE.h; y += step) {
    for (let x = 2; x < SIZE.w; x += step) {
      const hit = h.instance.hitTest?.(x, y);
      if (!hit) continue;
      const key = `${hitKey(hit.target)}${hit.target.kind === 'question' && hit.target.answer !== undefined ? '/answer' : ''}${hit.target.kind === 'scene' && hit.target.choice !== undefined ? '/choice' : ''}`;
      if (!found.has(key)) found.set(key, { x, y, target: hit.target });
      // The box answered holds the point (a small part within HIT_MIN of its middle).
      const pad = (n: number) => Math.max(0, (HIT_MIN - n) / 2) + 1e-6;
      expect(x).toBeGreaterThanOrEqual(hit.box.x - pad(hit.box.w));
      expect(x).toBeLessThanOrEqual(hit.box.x + hit.box.w + pad(hit.box.w));
      expect(y).toBeGreaterThanOrEqual(hit.box.y - pad(hit.box.h));
      expect(y).toBeLessThanOrEqual(hit.box.y + hit.box.h + pad(hit.box.h));
    }
  }
  return found;
}

function seenOver(h: Harness, seconds: number): Set<string> {
  const keys = new Set<string>();
  for (let s = 0; s < seconds; s += 0.5) {
    h.frames(30);
    for (const key of scan(h, 16).keys()) keys.add(key);
  }
  return keys;
}

function offCanvasAnswersNothing(h: Harness) {
  for (const [x, y] of [[-4, 20], [SIZE.w + 4, 20], [20, -4], [20, SIZE.h + 4], [Number.NaN, 3]] as const) expect(h.instance.hitTest?.(x, y) ?? null).toBeNull();
}

function asksChangeNothing(h: Harness) {
  const before = JSON.stringify(h.inspect());
  for (let i = 0; i < 50; i += 1) h.instance.hitTest?.(i * 7, i * 12);
  // v2.0 step 2: the whole record (the editor's callouts) agrees with the scan and changes nothing either.
  const listed = new Set((h.instance.parts?.() ?? []).map((p) => hitKey(p.target)));
  for (const key of scan(h, 16).keys()) expect(listed.has(key.split('/')[0] ?? key)).toBe(true);
  for (const part of h.instance.parts?.() ?? []) expect(part.box.w > 0 && part.box.h > 0).toBe(true);
  expect(JSON.stringify(h.inspect())).toBe(before);
}

// The scans ask thousands of points each; under a busy PC's load they take seconds.
describe('the editor’s hit test, per template (v1.2 step 5)', { timeout: 30_000 }, () => {
  it('runner: the runner, obstacles, coins, the ground, the sky, a power-up and the title card', async () => {
    const h = run(runner, { params: { speed: 6, gravity: 1, coins: true, theme: 'day', move: 'jump', obstacles: 'crates', powerup: 'shield' } }, { runner: img, obstacle: img, coin: img, ground: img });
    await settle();
    h.frames(30);
    const early = scan(h);
    expect([...early.keys()]).toEqual(expect.arrayContaining(['part:sky', 'slot:ground', 'slot:runner', 'text:title']));
    // The runner answers at its own middle, over the sky behind it.
    const runnerAt = early.get('slot:runner');
    expect(runnerAt && h.instance.hitTest?.(runnerAt.x, runnerAt.y)?.target).toEqual({ kind: 'slot', id: 'runner' });
    expect(h.instance.hitTest?.(SIZE.w / 2, 20)?.target).toEqual({ kind: 'part', id: 'sky' });
    expect(h.instance.hitTest?.(SIZE.w / 2, SIZE.h - 10)?.target).toEqual({ kind: 'slot', id: 'ground' });
    const later = seenOver(h, 14);
    expect([...later]).toEqual(expect.arrayContaining(['slot:obstacle', 'slot:coin', 'part:power']));
    offCanvasAnswersNothing(h);
    asksChangeNothing(h);
  });

  it('tap-timing: the hero, the targets, the backdrop and the title card', async () => {
    const h = run(tapTiming, {}, { hero: img, target: img, backdrop: img });
    await settle();
    h.frames(30);
    const keys = new Set(scan(h).keys());
    for (const key of seenOver(h, 4)) keys.add(key);
    expect([...keys]).toEqual(expect.arrayContaining(['slot:backdrop', 'slot:hero', 'slot:target', 'text:title']));
    offCanvasAnswersNothing(h);
    asksChangeNothing(h);
  });

  it('flick: the puck, the goals, the walls, the table and the title card', async () => {
    const h = run(flick, { params: { walls: 3 } }, { puck: img, goal: img, wall: img });
    await settle();
    h.frames(30);
    expect([...scan(h).keys()]).toEqual(expect.arrayContaining(['part:table', 'slot:goal', 'slot:wall', 'text:title']));
    // Past the title card (it lies over the launch pad), the puck.
    h.frames(180);
    const keys = [...scan(h).keys()];
    expect(keys).toEqual(expect.arrayContaining(['part:table', 'slot:puck', 'slot:goal', 'slot:wall']));
    offCanvasAnswersNothing(h);
    asksChangeNothing(h);
  });

  it('quiz: the title card, the backdrop, the host, then the question and each answer (by its index in the question)', async () => {
    const h = run(quiz, { params: { shuffle: false } }, { backdrop: img, host: img });
    await settle();
    h.frames(30);
    expect([...scan(h).keys()]).toEqual(expect.arrayContaining(['slot:backdrop', 'slot:host', 'text:title']));
    h.frames(150);
    const asking = scan(h);
    expect([...asking.keys()]).toEqual(expect.arrayContaining(['slot:backdrop', 'slot:host', 'question:0', 'question:0/answer']));
    const answer = asking.get('question:0/answer');
    expect(answer?.target).toMatchObject({ kind: 'question', index: 0, answer: expect.any(Number) });
    // Each answer box answers its own answer index (shuffle off: the order on screen).
    const info = h.inspect();
    for (let i = 0; i < Number(info.answers); i += 1) expect(h.instance.hitTest?.(Number(info[`answer${i}x`]), Number(info[`answer${i}y`]))?.target).toEqual({ kind: 'question', index: 0, answer: i });
    offCanvasAnswersNothing(h);
    asksChangeNothing(h);
  });

  it('story: the title card, the place on show, the character, the scene’s words and each choice', async () => {
    const h = run(story, { params: { typing: 'instant', timer: 0 } });
    await settle();
    h.frames(30);
    expect([...scan(h).keys()]).toEqual(expect.arrayContaining(['text:title']));
    h.frames(150);
    const keys = [...scan(h).keys()];
    const scene = h.game.content?.kind === 'story' ? h.game.content.scenes[0] : undefined;
    expect(keys).toEqual(expect.arrayContaining([`slot:${scene?.place}`, 'scene:0', 'scene:0/choice']));
    if (scene?.who) expect(keys).toContain(`slot:${scene.who}`);
    const info = h.inspect();
    for (let i = 0; i < Number(info.choices); i += 1) expect(h.instance.hitTest?.(Number(info[`choice${i}x`]), Number(info[`choice${i}y`]))?.target).toEqual({ kind: 'scene', index: 0, choice: i });
    offCanvasAnswersNothing(h);
    asksChangeNothing(h);
  });

  it('a hit map reports only what the manifest names, topmost first, small parts within HIT_MIN', () => {
    const manifest = getManifest('runner');
    const map = hitMap(manifest);
    map.add({ kind: 'part', id: 'sky' }, 0, 0, 100, 100);
    map.add({ kind: 'slot', id: 'jump' }, 0, 0, 100, 100);
    map.add({ kind: 'part', id: 'nope' }, 0, 0, 100, 100);
    map.add({ kind: 'slot', id: 'coin' }, 50, 50, 10, 10);
    expect(map.at(55, 55)?.target).toEqual({ kind: 'slot', id: 'coin' });
    expect(map.at(55 - 12, 55)?.target).toEqual({ kind: 'slot', id: 'coin' });
    expect(map.at(20, 20)?.target).toEqual({ kind: 'part', id: 'sky' });
    expect(map.at(200, 200)).toBeNull();
    map.clear();
    expect(map.at(55, 55)).toBeNull();
  });
});
