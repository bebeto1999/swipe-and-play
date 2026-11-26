import { describe, expect, it } from 'vitest';
import { randomDeck } from '@sap/deck';
import { applyPatch, canRedo, canUndo, diff, emptyHistory, record, redo, stepOf, undo, type JsonValue } from './patch';

// v2.0 step 14: Studio's undo as JSON patches. A diff applied gives the other document, its reverse gives the first back,
// over hand-made cases and random valid decks; the history keeps steps, merges a key's run, and undoes and redoes.

const decks = Array.from({ length: 12 }, (_, seed) => randomDeck(seed) as unknown as JsonValue);

describe('JSON patches', () => {
  it('turns one document into another and back', () => {
    const cases: Array<[JsonValue, JsonValue]> = [
      [{ a: 1 }, { a: 2 }],
      [{ a: 1, b: [1, 2, 3] }, { b: [1, 3], c: 'x' }],
      [[1, 2], [1, 2, 3, 4]],
      [{ 'a/b': { '~c': true } }, { 'a/b': { '~c': false, d: null } }],
      [{ a: [{ x: 1 }] }, { a: [] }],
      [1, 'one'],
    ];
    for (const [a, b] of cases) {
      expect(applyPatch(a, diff(a, b))).toEqual(b);
      expect(applyPatch(b, diff(b, a))).toEqual(a);
    }
  });

  it('crosses between random valid decks both ways, without touching the inputs', () => {
    for (let i = 0; i < decks.length - 1; i += 1) {
      const a = decks[i] as JsonValue;
      const b = decks[i + 1] as JsonValue;
      const before = JSON.stringify(a);
      expect(applyPatch(a, diff(a, b))).toEqual(b);
      expect(applyPatch(b, diff(b, a))).toEqual(a);
      expect(JSON.stringify(a)).toBe(before);
    }
  });

  it('writes only what changed', () => {
    expect(diff({ a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 } })).toEqual([{ op: 'replace', path: '/b/c', value: 3 }]);
    expect(diff({ a: 1 }, { a: 1 })).toEqual([]);
    expect(stepOf({ a: 1 }, { a: 1 })).toBeNull();
  });

  it('refuses a path that is not there', () => {
    expect(() => applyPatch({ a: 1 }, [{ op: 'replace', path: '/b/c', value: 1 }])).toThrow();
  });
});

describe('the history', () => {
  it('undoes and redoes step by step', () => {
    const v0 = { dials: {} as Record<string, string> };
    const v1 = { dials: { speed: 'hectic' } };
    const v2 = { dials: { speed: 'hectic', gravity: 'floaty' } };
    let h = record(record(emptyHistory(), v0, v1), v1, v2);
    expect(h.past).toHaveLength(2);
    const back1 = undo(h, v2);
    expect(back1?.doc).toEqual(v1);
    const back2 = undo(back1!.history, back1!.doc);
    expect(back2?.doc).toEqual(v0);
    expect(canUndo(back2!.history)).toBe(false);
    const again = redo(back2!.history, back2!.doc);
    expect(again?.doc).toEqual(v1);
    h = record(again!.history, v1, { dials: { speed: 'chill' } });
    expect(canRedo(h)).toBe(false);
  });

  it('keeps one step for a run of edits of the same key', () => {
    const v0 = { speed: 'normal' };
    let h = record(emptyHistory(), v0, { speed: 'chill' }, 'dial:speed');
    h = record(h, { speed: 'chill' }, { speed: 'hectic' }, 'dial:speed');
    expect(h.past).toHaveLength(1);
    expect(undo(h, { speed: 'hectic' })?.doc).toEqual(v0);
  });
});
