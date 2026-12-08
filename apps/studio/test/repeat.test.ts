import { describe, expect, it } from 'vitest';
import { newObject } from '@sap/mminer/core/defaults';
import { makeRepeats, MAX_REPEAT } from '@/studio/repeat';

describe('Objects › Repeat…', () => {
  it('fills a grid from the original with counting names and new ids', () => {
    const coin = newObject('primitive', 'Coin', [1, 2, 0]);
    const other = newObject('primitive', 'Coin 3', [0, 0, 0]);
    const copies = makeRepeats([coin, other], coin, { cols: 3, rows: 2, dx: 1.5, dRow: -1, rowAxis: 1 });
    expect(copies).toHaveLength(5);
    expect(copies.map((c) => c.position)).toEqual([[2.5, 2, 0], [4, 2, 0], [1, 1, 0], [2.5, 1, 0], [4, 1, 0]]);
    expect(copies.map((c) => c.name)).toEqual(['Coin 2', 'Coin 4', 'Coin 5', 'Coin 6', 'Coin 7']);
    expect(new Set(copies.map((c) => c.id)).size).toBe(5);
    expect(copies.every((c) => c.id !== coin.id)).toBe(true);
    expect(coin.position).toEqual([1, 2, 0]); // original untouched
  });

  it('rows go along Z in 3D and objects under the original come along with new parents', () => {
    const plate = newObject('primitive', 'Plate', [0, 0, 0]);
    const screw = newObject('primitive', 'Screw', [0.5, 0, 0]);
    screw.parent = plate.id;
    const copies = makeRepeats([plate, screw], plate, { cols: 1, rows: 3, dx: 0, dRow: 2, rowAxis: 2 });
    expect(copies).toHaveLength(4);
    const roots = copies.filter((c) => c.parent === null);
    expect(roots.map((r) => r.position[2])).toEqual([2, 4]);
    for (const r of roots) {
      const kids = copies.filter((c) => c.parent === r.id);
      expect(kids).toHaveLength(1);
      expect(kids[0].position).toEqual([0.5, 0, 0]); // local to its new parent
    }
  });

  it('caps very large grids', () => {
    const a = newObject('primitive', 'Tile', [0, 0, 0]);
    expect(makeRepeats([a], a, { cols: 100, rows: 100, dx: 1, dRow: 1, rowAxis: 1 }).length).toBe(MAX_REPEAT);
  });
});
