/**
 * Objects › … › Repeat…: copies of an object in a row or a grid (a quick level painter).
 */
import type { SceneObject } from '@sap/mminer/core/schema';
import { clone } from '@sap/mminer/core/defaults';
import { uid } from '@sap/mminer/core/ids';

/** Ids of every object under `id` (children, grandchildren…). */
function subtreeIds(objects: SceneObject[], id: string): Set<string> {
  const out = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const o of objects) if (o.parent && (o.parent === id || out.has(o.parent)) && !out.has(o.id) && o.id !== id) { out.add(o.id); grew = true; }
  }
  return out;
}

export interface RepeatOptions {
  /** Copies across (including the original). */
  cols: number;
  /** Rows (including the original's row). */
  rows: number;
  /** Step between columns along X (metres). */
  dx: number;
  /** Step between rows (metres) along `rowAxis`. */
  dRow: number;
  /** 1 = rows go along Y (2D scenes), 2 = along Z (3D floors). */
  rowAxis: 1 | 2;
}

export const MAX_REPEAT = 400;

/**
 * Copies of `src` filling a cols × rows grid that starts at the original (which stays where it is).
 * Objects under it are copied too. Names count up from the original's ("Coin" → "Coin 2", "Coin 3"…).
 */
export function makeRepeats(all: SceneObject[], src: SceneObject, opts: RepeatOptions): SceneObject[] {
  const cols = Math.max(1, Math.floor(opts.cols)), rows = Math.max(1, Math.floor(opts.rows));
  const names = new Set(all.map((o) => o.name));
  const base = src.name.replace(/\s+\d+$/, '');
  let n = 2;
  const nextName = () => { while (names.has(`${base} ${n}`)) n++; const s = `${base} ${n}`; names.add(s); return s; };
  const under = subtreeIds(all, src.id);
  const subtree = all.filter((o) => under.has(o.id));
  const out: SceneObject[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 0 && c === 0) continue;
      if (out.length >= MAX_REPEAT) return out;
      const ids = new Map<string, string>();
      const root = clone(src);
      root.id = uid('o'); ids.set(src.id, root.id);
      root.name = nextName();
      root.position = [src.position[0] + c * opts.dx, src.position[1], src.position[2]];
      root.position[opts.rowAxis] += r * opts.dRow;
      root.behaviours = root.behaviours.map((b) => ({ ...b, id: uid('b') }));
      out.push(root);
      for (const o of subtree) ids.set(o.id, uid('o'));
      for (const o of subtree) {
        const k = clone(o);
        k.id = ids.get(o.id)!;
        k.parent = o.parent ? ids.get(o.parent) ?? o.parent : null;
        k.behaviours = k.behaviours.map((b) => ({ ...b, id: uid('b') }));
        out.push(k);
      }
    }
  }
  return out;
}
