import { describe, expect, it } from 'vitest';
import { HIT_KINDS, PARTS_MAX, hitKey, inHitBox, isHitAnswer, isHitBox, isHitTarget, isPartsAnswer } from './hit';

describe('hit targets (v1.2 step 5, the editor’s tap to edit)', () => {
  it('name a manifest part: a slot, a scene part, a text slot, a question (and answer), a scene (and choice)', () => {
    expect(HIT_KINDS).toEqual(['slot', 'part', 'text', 'question', 'scene']);
    for (const target of [{ kind: 'slot', id: 'runner' }, { kind: 'part', id: 'sky' }, { kind: 'text', id: 'title' }, { kind: 'question', index: 2, answer: 1 }, { kind: 'scene', index: 0 }]) expect(isHitTarget(target)).toBe(true);
    for (const bad of [{ kind: 'slot' }, { kind: 'slot', id: 'Runner' }, { kind: 'question', index: 1.5 }, { kind: 'scene', index: 0, choice: -1 }, { kind: 'sound', id: 'jump' }, null, 'slot:runner']) expect(isHitTarget(bad)).toBe(false);
  });

  it('a key per part: an answer or a choice opens its question or scene', () => {
    expect(hitKey({ kind: 'slot', id: 'runner' })).toBe('slot:runner');
    expect(hitKey({ kind: 'part', id: 'sky' })).toBe('part:sky');
    expect(hitKey({ kind: 'question', index: 2, answer: 3 })).toBe('question:2');
    expect(hitKey({ kind: 'scene', index: 1, choice: 0 })).toBe('scene:1');
  });

  it('a parts answer (v2.0 step 2) carries its id and every drawn part with its box, up to PARTS_MAX', () => {
    const part = { target: { kind: 'slot', id: 'runner' }, box: { x: 1, y: 2, w: 3, h: 4 } };
    expect(isPartsAnswer({ id: 3, parts: [] })).toBe(true);
    expect(isPartsAnswer({ id: 3, parts: [part, { target: { kind: 'question', index: 1, answer: 0 }, box: { x: 0, y: 0, w: 10, h: 10 } }] })).toBe(true);
    expect(isPartsAnswer({ id: 3, parts: [{ target: { kind: 'slot', id: 'runner' } }] })).toBe(false);
    expect(isPartsAnswer({ id: 3, parts: [{ target: null, box: part.box }] })).toBe(false);
    expect(isPartsAnswer({ id: '3', parts: [] })).toBe(false);
    expect(isPartsAnswer({ id: 3 })).toBe(false);
    expect(isPartsAnswer({ id: 3, parts: Array.from({ length: PARTS_MAX + 1 }, () => part) })).toBe(false);
  });

  it('answers carry their id, a target or null, and maybe the box', () => {
    expect(isHitAnswer({ id: 1, target: null })).toBe(true);
    expect(isHitAnswer({ id: 1, target: { kind: 'part', id: 'sky' }, box: { x: 0, y: 0, w: 360, h: 640 } })).toBe(true);
    expect(isHitAnswer({ id: '1', target: null })).toBe(false);
    expect(isHitBox({ x: 0, y: 0, w: 1, h: Number.POSITIVE_INFINITY })).toBe(false);
    expect(inHitBox({ x: 10, y: 10, w: 20, h: 20 }, 30, 30)).toBe(true);
    expect(inHitBox({ x: 10, y: 10, w: 20, h: 20 }, 31, 30)).toBe(false);
  });
});
