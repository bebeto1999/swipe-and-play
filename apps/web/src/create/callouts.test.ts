import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PartBox } from '@sap/shared';
import { LibrarySchema, editorParts, quiz, runner, starterGame, type EditorPart, type Library } from '@sap/templates';
import { CALLOUT_MAX_W, calloutSize, calloutWords, heroKey, listOthers, mergeTiles, pickCalloutBoxes, placeCallouts, sameBoxes, shuffleLook, stageSizeOf, type CalloutContext } from './callouts';

// v2.0 step 2 (`credit0`, "Lite in Style 3"): the callouts' bookkeeping, pure. The engine's boxes in, one placed callout
// per part out, worded from the manifest and the draft, placed clear of the chrome and each other.

const LIBRARY: Library = LibrarySchema.parse(JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'library', 'library.json'), 'utf8')));
const STAGE = { w: 360, h: 640 };
const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const part = (key: string, parts: EditorPart[]) => parts.find((p) => p.key === key) as EditorPart;

describe('one box per part', () => {
  it('keeps, per part, the drawn box nearest the stage’s middle, and drops parts drawn only off the stage', () => {
    const parts: PartBox[] = [
      { target: { kind: 'part', id: 'sky' }, box: box(0, 0, 360, 640) },
      { target: { kind: 'slot', id: 'obstacle' }, box: box(400, 500, 40, 40) },
      { target: { kind: 'slot', id: 'obstacle' }, box: box(250, 500, 40, 40) },
      { target: { kind: 'slot', id: 'obstacle' }, box: box(170, 500, 40, 40) },
      { target: { kind: 'slot', id: 'coin' }, box: box(-30, 300, 24, 24) },
      { target: { kind: 'question', index: 1, answer: 0 }, box: box(20, 400, 320, 60) },
      { target: { kind: 'question', index: 1 }, box: box(20, 200, 320, 120) },
    ];
    const picked = pickCalloutBoxes(parts, STAGE);
    expect(picked.get('part:sky')).toEqual(box(0, 0, 360, 640));
    expect(picked.get('slot:obstacle')).toEqual(box(170, 500, 40, 40));
    expect(picked.has('slot:coin')).toBe(false);
    // An answer counts for its question: the question's own card, nearer the middle, wins.
    expect(picked.get('question:1')).toEqual(box(20, 200, 320, 120));
  });

  it('reads the stage from the element when it has layout, else from the widest box, else a phone', () => {
    expect(stageSizeOf({ w: 390, h: 700 }, [])).toEqual({ w: 390, h: 700 });
    expect(stageSizeOf({ w: 0, h: 0 }, [{ target: { kind: 'part', id: 'sky' }, box: box(0, 0, 320, 560) }])).toEqual({ w: 320, h: 560 });
    expect(stageSizeOf(null, [])).toEqual({ w: 360, h: 640 });
  });

  it('joins a part drawn as a row of tiles (the ground) into one wide box; other boxes pass', () => {
    const tiles: PartBox[] = [
      { target: { kind: 'slot', id: 'ground' }, box: box(-10, 560, 40, 80) },
      { target: { kind: 'slot', id: 'ground' }, box: box(30, 560, 40, 80) },
      { target: { kind: 'slot', id: 'ground' }, box: box(70, 560, 40, 80) },
      { target: { kind: 'slot', id: 'coin' }, box: box(100, 400, 24, 24) },
      { target: { kind: 'slot', id: 'coin' }, box: box(140, 380, 24, 24) },
    ];
    expect(mergeTiles(tiles).map((p) => p.box)).toEqual([box(-10, 560, 120, 80), box(100, 400, 24, 24), box(140, 380, 24, 24)]);
    expect(pickCalloutBoxes(tiles, STAGE).get('slot:ground')).toEqual(box(-10, 560, 120, 80));
  });

  it('tells the same boxes from moved ones', () => {
    const a = new Map([['slot:runner', box(10, 20, 46, 46)]]);
    expect(sameBoxes(a, new Map([['slot:runner', box(10.2, 20.4, 46, 46)]]))).toBe(true);
    expect(sameBoxes(a, new Map([['slot:runner', box(12, 20, 46, 46)]]))).toBe(false);
    expect(sameBoxes(a, new Map())).toBe(false);
  });
});

describe('the words on a callout', () => {
  const draft = starterGame(runner, { id: 'c', creator: 'a guest', library: LIBRARY });
  const parts = editorParts(runner, draft);
  const ctx: CalloutContext = { manifest: runner, draft, library: LIBRARY, ownName: () => null, hero: 'slot:runner' };

  it('a picture slot: its name and the look’s label; the hero reads "Your …" and offers the pencil', () => {
    expect(calloutWords(part('slot:runner', parts), ctx)).toEqual({ label: `Your runner: ${LIBRARY.looks.find((l) => `/library/runner/runner/${l.id}.svg` === draft.assets.runner)?.label}`, hint: 'tap to change or draw it' });
    const obstacle = calloutWords(part('slot:obstacle', parts), ctx);
    expect(obstacle.label).toMatch(/^Obstacle: [A-Z]/);
    expect(obstacle.hint).toBe('tap for another look');
    // An optional slot says it can be empty; an empty one reads None.
    expect(calloutWords(part('slot:coin', parts), ctx).hint).toBe('tap for another, or none');
    expect(calloutWords(part('slot:coin', parts), { ...ctx, draft: { ...draft, assets: Object.fromEntries(Object.entries(draft.assets).filter(([slot]) => slot !== 'coin')) } }).label).toBe('Coin: None');
    // The creator's own picture is named as theirs.
    expect(calloutWords(part('slot:runner', parts), { ...ctx, ownName: () => 'Your drawing' }).label).toBe('Your runner: Your drawing');
  });

  it('a scene part: the chosen choice and the others as the hint; the title: its words', () => {
    expect(calloutWords(part('part:sky', parts), ctx)).toEqual({ label: 'Sky: Day', hint: 'tap for dusk or night' });
    expect(calloutWords(part('part:power', parts), { ...ctx, draft: { ...draft, params: { ...draft.params, powerup: 'shield' } } })).toEqual({ label: 'Power-up: Shield', hint: 'tap for another one' });
    expect(calloutWords(part('text:title', parts), ctx)).toEqual({ label: `Title: ${draft.title}`, hint: 'tap to change the words' });
    expect(listOthers(['Dusk'])).toBe('dusk');
    expect(listOthers(['A', 'B', 'C'])).toBe('a, b or c');
  });

  it('a quiz question: its first words, or that it is not written yet', () => {
    const q = starterGame(quiz, { id: 'q', creator: 'a guest', library: LIBRARY });
    const qParts = editorParts(quiz, q);
    const qCtx: CalloutContext = { manifest: quiz, draft: q, library: LIBRARY, ownName: () => null, hero: null };
    const first = calloutWords(part('question:0', qParts), qCtx);
    expect(first.label.startsWith('Question 1: ')).toBe(true);
    expect(first.hint).toBe('tap to change the words');
    const content = q.content?.kind === 'quiz' ? q.content : null;
    const blank = content ? { ...q, content: { ...content, questions: content.questions.map((item, i) => (i === 0 ? { ...item, text: '' } : item)) } } : q;
    expect(calloutWords(part('question:0', qParts), { ...qCtx, draft: blank }).label).toBe('Question 1: not written yet');
  });

  it('the lime part: the first image slot, the open sheet’s part, or a text template’s shown item', () => {
    expect(heroKey(runner, new Set(['part:sky', 'slot:runner']), null)).toBe('slot:runner');
    expect(heroKey(runner, new Set(['part:sky']), 'part:sky')).toBe('part:sky');
    expect(heroKey(quiz, new Set(['slot:backdrop', 'question:2']), null)).toBe('question:2');
    expect(heroKey(quiz, new Set(['slot:backdrop']), null)).toBe('slot:host');
  });

  it('sizes a callout from its words, capped so a long hint wraps', () => {
    const small = calloutSize({ label: 'Sky: Day', hint: 'tap' });
    expect(small.w).toBeGreaterThanOrEqual(72);
    expect(small.h).toBeGreaterThan(30);
    const wide = calloutSize({ label: 'Question 1: Which ocean is the', hint: 'tap to change the words and everything under them' });
    expect(wide.w).toBe(CALLOUT_MAX_W);
    expect(wide.h).toBeGreaterThan(small.h);
  });
});

describe('placing the callouts', () => {
  const size = { w: 120, h: 44 };

  it('a scene-sized box takes the top-left corner under the pill; a thing is called out from above its middle; the ground is labelled on its strip', () => {
    const placed = placeCallouts(
      [
        { key: 'part:sky', box: box(0, 0, 360, 640), size },
        { key: 'slot:runner', box: box(40, 500, 46, 46), size, first: true },
        { key: 'slot:ground', box: box(0, 580, 360, 60), size },
        { key: 'slot:coin', box: box(200, 380, 24, 24), size },
      ],
      STAGE,
      [],
      72,
    );
    const by = new Map(placed.map((p) => [p.key, p]));
    expect(by.get('part:sky')).toMatchObject({ x: 12, y: 72, side: 'inside' });
    // The hero is called out from beside, to its right, so a jump never lands under its label; the tail points at its head.
    const runnerAt = by.get('slot:runner');
    expect(runnerAt).toMatchObject({ side: 'beside', x: 40 + 46 + 6 });
    expect(runnerAt && runnerAt.y + runnerAt.h).toBe(500 + 12);
    expect(runnerAt?.tail).toBe(size.h - 14);
    const coin = by.get('slot:coin');
    expect(coin?.side).toBe('above');
    expect(coin && coin.y + coin.h).toBeLessThanOrEqual(380);
    expect(coin?.x).toBe(212 - 60);
    const ground = by.get('slot:ground');
    expect(ground?.side).toBe('inside');
    expect(ground?.y).toBe(586);
    expect(ground && ground.x + ground.w).toBe(STAGE.w - 8);
  });

  it('never overlaps the chrome or another callout, and goes below a thing when the top is taken', () => {
    const rail = { x: 288, y: 220, w: 72, h: 200 };
    const placed = placeCallouts(
      [
        { key: 'a', box: box(300, 300, 30, 30), size },
        { key: 'b', box: box(120, 90, 30, 30), size },
        { key: 'c', box: box(130, 100, 30, 30), size },
      ],
      STAGE,
      [rail],
      72,
    );
    const rects = placed.map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h }));
    const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    for (let i = 0; i < rects.length; i += 1) {
      expect(overlaps(rects[i] as never, rail)).toBe(false);
      for (let j = i + 1; j < rects.length; j += 1) expect(overlaps(rects[i] as never, rects[j] as never)).toBe(false);
    }
    // Every callout stays on the stage.
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(STAGE.w);
      expect(r.y).toBeGreaterThanOrEqual(72);
      expect(r.y + r.h).toBeLessThanOrEqual(STAGE.h);
    }
    // The thing near the top has no room above: its callout sits below it.
    expect(placed.find((p) => p.key === 'b')?.side).toBe('below');
  });
});

describe('Shuffle the look', () => {
  it('gives every library picture slot another look and every scene part another choice, in one change; own pictures stay', () => {
    const draft = starterGame(runner, { id: 'c', creator: 'a guest', library: LIBRARY });
    draft.assets.obstacle = 'photo:mine';
    let n = 0;
    const random = () => [0.1, 0.9, 0.5, 0.3, 0.7][n++ % 5] as number;
    const next = shuffleLook(runner, draft, LIBRARY, random, (slot) => draft.assets[slot]?.startsWith('photo:') === true);
    expect(next).not.toBeNull();
    expect(next?.assets.runner).not.toBe(draft.assets.runner);
    expect(next?.assets.runner).toMatch(/^\/library\/runner\/runner\//);
    expect(next?.assets.obstacle).toBe('photo:mine');
    expect(next?.params.theme).not.toBe(draft.params.theme);
    expect(['day', 'dusk', 'night']).toContain(next?.params.theme);
    // Sounds, moves and levels are not the look.
    expect(next?.assets.jump).toBe(draft.assets.jump);
    expect(next?.params.move).toBe(draft.params.move);
    expect(next?.levels).toBe(draft.levels);
  });

  it('answers null when nothing can change (no library, no scene parts)', () => {
    const draft = starterGame(quiz, { id: 'q', creator: 'a guest' });
    expect(shuffleLook(quiz, draft, null, () => 0.5, () => false)).toBeNull();
  });
});
