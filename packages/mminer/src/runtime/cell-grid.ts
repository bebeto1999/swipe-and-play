/**
 * A grid of small whole-number cells (0..255) with the fast area helpers territory games need:
 * fill a rectangle, swap one value for another, count, and claim everything a value closes in
 * (Paper.io style: a trail that returns home turns into land, and so does every cell it encloses).
 *
 * Pure data, no PlayCanvas: the Paint grid built-in (paint-grid.ts) draws it on a sprite, and tests
 * use it directly. Columns run along +x from the left edge, rows along +y from the bottom edge.
 */

export interface ClaimResult {
  /** Cells that changed to the owner (trail cells included). */
  claimed: number;
  /** How many cells each other value lost, by value: { "2": 14 }. */
  from: Record<string, number>;
}

export class CellGrid {
  readonly cells: Uint8Array;
  /** Bumped on every change, so a renderer knows when to redraw. */
  version = 0;
  private queue: Int32Array;
  private seen: Uint8Array;

  constructor(readonly cols: number, readonly rows: number) {
    this.cols = Math.max(1, Math.min(1024, Math.floor(cols)));
    this.rows = Math.max(1, Math.min(1024, Math.floor(rows)));
    this.cells = new Uint8Array(this.cols * this.rows);
    this.queue = new Int32Array(this.cols * this.rows);
    this.seen = new Uint8Array(this.cols * this.rows);
  }

  inside(c: number, r: number): boolean { return c >= 0 && r >= 0 && c < this.cols && r < this.rows; }

  /** The value at a cell, or -1 outside the grid. */
  get(c: number, r: number): number {
    c = Math.floor(c); r = Math.floor(r);
    return this.inside(c, r) ? this.cells[r * this.cols + c] : -1;
  }

  /** Sets one cell; returns the value it had (-1 outside, nothing changes). */
  set(c: number, r: number, v: number): number {
    c = Math.floor(c); r = Math.floor(r);
    if (!this.inside(c, r)) return -1;
    const i = r * this.cols + c, old = this.cells[i];
    const nv = clampValue(v);
    if (old !== nv) { this.cells[i] = nv; this.version++; }
    return old;
  }

  /** Fills the rectangle between two corner cells (inclusive, clipped to the grid); returns cells changed. */
  fillRect(c0: number, r0: number, c1: number, r1: number, v: number): number {
    const nv = clampValue(v);
    const ca = Math.max(0, Math.floor(Math.min(c0, c1))), cb = Math.min(this.cols - 1, Math.floor(Math.max(c0, c1)));
    const ra = Math.max(0, Math.floor(Math.min(r0, r1))), rb = Math.min(this.rows - 1, Math.floor(Math.max(r0, r1)));
    let n = 0;
    for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) {
      const i = r * this.cols + c;
      if (this.cells[i] !== nv) { this.cells[i] = nv; n++; }
    }
    if (n) this.version++;
    return n;
  }

  /** Every cell holding `from` becomes `to`; returns how many changed. */
  replace(from: number, to: number): number {
    const a = clampValue(from), b = clampValue(to);
    if (a === b) return 0;
    let n = 0;
    const cells = this.cells;
    for (let i = 0; i < cells.length; i++) if (cells[i] === a) { cells[i] = b; n++; }
    if (n) this.version++;
    return n;
  }

  /** How many cells hold this value. */
  count(v: number): number {
    const a = clampValue(v);
    let n = 0;
    const cells = this.cells;
    for (let i = 0; i < cells.length; i++) if (cells[i] === a) n++;
    return n;
  }

  /** Counts of every value present: index = value. */
  histogram(): number[] {
    const h = new Array<number>(256).fill(0);
    for (let i = 0; i < this.cells.length; i++) h[this.cells[i]]++;
    return h;
  }

  /** Sets every cell. */
  clear(v = 0): void { this.cells.fill(clampValue(v)); this.version++; }

  /**
   * Claims for `owner` every `trail` cell and every cell they and the owner's cells close in: a flood
   * from the grid's border through cells that are not the owner's (4-connected, so a diagonal line
   * still seals) marks the outside; whatever it cannot reach becomes the owner's.
   */
  claimEnclosed(owner: number, trail = -1): ClaimResult {
    const own = clampValue(owner);
    const cols = this.cols, rows = this.rows, cells = this.cells;
    const from: Record<string, number> = {};
    let claimed = 0;
    if (trail >= 0) {
      const t = clampValue(trail);
      for (let i = 0; i < cells.length; i++) if (cells[i] === t) { cells[i] = own; claimed++; }
    }
    const seen = this.seen, q = this.queue;
    seen.fill(0);
    let head = 0, tail = 0;
    const push = (i: number) => { if (!seen[i] && cells[i] !== own) { seen[i] = 1; q[tail++] = i; } };
    for (let c = 0; c < cols; c++) { push(c); push((rows - 1) * cols + c); }
    for (let r = 0; r < rows; r++) { push(r * cols); push(r * cols + cols - 1); }
    while (head < tail) {
      const i = q[head++];
      const c = i % cols;
      if (c > 0) push(i - 1);
      if (c < cols - 1) push(i + 1);
      if (i >= cols) push(i - cols);
      if (i < cells.length - cols) push(i + cols);
    }
    for (let i = 0; i < cells.length; i++) {
      if (seen[i] || cells[i] === own) continue;
      const old = cells[i];
      if (old !== 0) from[old] = (from[old] ?? 0) + 1;
      cells[i] = own; claimed++;
    }
    if (claimed) this.version++;
    return { claimed, from };
  }
}

function clampValue(v: number): number { return Math.max(0, Math.min(255, Math.floor(Number(v) || 0))); }

/** Where a grid lies in the world: its centre and size (x across, y up). */
export interface GridFrame { x: number; y: number; w: number; h: number }

/**
 * The methods the Paint grid built-in adds to its object (me.setCell, me.claimEnclosed...), over a
 * grid and the frame it covers in the world. Tests put the same methods on a stand-in actor.
 */
export function cellGridMethods(grid: CellGrid, frame: () => GridFrame) {
  const cellOf = (p: unknown): [number, number] | null => {
    const v = toXY(p);
    if (!v) return null;
    const f = frame();
    const c = Math.floor((v[0] - (f.x - f.w / 2)) / (f.w / grid.cols));
    const r = Math.floor((v[1] - (f.y - f.h / 2)) / (f.h / grid.rows));
    return grid.inside(c, r) ? [c, r] : null;
  };
  return {
    gridCols: () => grid.cols,
    gridRows: () => grid.rows,
    getCell: (c: number, r: number) => grid.get(c, r),
    setCell: (c: number, r: number, v: number) => grid.set(c, r, v),
    fillCells: (c0: number, r0: number, c1: number, r1: number, v: number) => grid.fillRect(c0, r0, c1, r1, v),
    replaceCells: (from: number, to: number) => grid.replace(from, to),
    countCells: (v: number) => grid.count(v),
    cellCounts: () => grid.histogram(),
    clearGrid: (v = 0) => grid.clear(v),
    claimEnclosed: (owner: number, trail?: number) => grid.claimEnclosed(owner, trail ?? -1),
    /** The cell [col, row] under a world point, or null off the grid. */
    cellAt: (p: unknown) => cellOf(p),
    /** The world point at the centre of a cell. */
    cellCenter: (c: number, r: number): [number, number, number] => {
      const f = frame();
      return [f.x - f.w / 2 + (Math.floor(c) + 0.5) * (f.w / grid.cols), f.y - f.h / 2 + (Math.floor(r) + 0.5) * (f.h / grid.rows), 0];
    },
    /** World size of one cell [width, height]. */
    cellSize: (): [number, number] => { const f = frame(); return [f.w / grid.cols, f.h / grid.rows]; },
  };
}

function toXY(p: unknown): [number, number] | null {
  if (Array.isArray(p)) return [Number(p[0]), Number(p[1])];
  if (p && typeof p === 'object') {
    const o = p as { position?: unknown; x?: unknown; y?: unknown };
    if (Array.isArray(o.position)) return [Number(o.position[0]), Number(o.position[1])];
    if (typeof o.x === 'number' && typeof o.y === 'number') return [o.x, o.y];
  }
  return null;
}

/** "#RGB", "#RRGGBB" or "#RRGGBBAA" (or "none" / "" for clear) as 0..255 channels. */
export function parseCellColor(hex: string): [number, number, number, number] {
  let h = String(hex ?? '').trim();
  if (!h || h === 'none' || h === 'transparent') return [0, 0, 0, 0];
  if (h.startsWith('#')) h = h.slice(1);
  if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (!Number.isFinite(n)) return [0, 0, 0, 0];
  const a = h.length >= 8 ? parseInt(h.slice(6, 8), 16) : 255;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, Number.isFinite(a) ? a : 255];
}

/** Writes the grid into RGBA pixels (row 0 of the image is the TOP row of the grid). */
export function paintPixels(grid: CellGrid, palette: Array<[number, number, number, number]>, out: Uint8Array): void {
  const { cols, rows, cells } = grid;
  for (let r = 0; r < rows; r++) {
    const src = r * cols, dst = (rows - 1 - r) * cols;
    for (let c = 0; c < cols; c++) {
      const col = palette[cells[src + c]] ?? palette[0] ?? [0, 0, 0, 0];
      const o = (dst + c) * 4;
      out[o] = col[0]; out[o + 1] = col[1]; out[o + 2] = col[2]; out[o + 3] = col[3];
    }
  }
}
