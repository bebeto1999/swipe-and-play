/**
 * The "Paint grid" built-in: covers a sprite with a grid of coloured cells that scripts paint one
 * cell, a rectangle or a whole enclosed area at a time. One texture, one draw call, however many
 * cells: territory maps (Paper.io), paint-the-floor puzzles, pixel art, fog of war, minimaps.
 *
 * Cell values are whole numbers 0..255; the palette says what colour each value is drawn in
 * (value 0 is clear by default, so the sprite's own colour or whatever is behind shows through).
 * The logic (claimEnclosed and friends) lives in cell-grid.ts.
 */
import * as pc from 'playcanvas';
import type { BuiltinDef } from './builtins';
import { CellGrid, cellGridMethods, paintPixels, parseCellColor } from './cell-grid';
import { OWN_MATERIALS, materialsChanged } from './world';

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);

export const DEFAULT_GRID_COLORS = 'none,#FF4F6A,#3D8BFF,#FFC93C,#2FD27A,#B44CFF,#FF8A3D,#22D3EE';

function paletteOf(list: unknown): Array<[number, number, number, number]> {
  const items = Array.isArray(list) ? list.map(String) : String(list ?? '').split(',');
  const pal: Array<[number, number, number, number]> = items.map((h) => parseCellColor(h.trim()));
  if (!pal.length) pal.push([0, 0, 0, 0]);
  return pal;
}

export const PAINT_GRID: BuiltinDef = {
  id: 'paintGrid', label: 'Paint grid', applies: ['sprite'],
  about: 'Covers the sprite with a grid of coloured cells that scripts paint: me.setCell(col, row, value), me.fillCells, me.claimEnclosed(owner, trail) for territory games, me.countCells(value) for percentages. Value 0 is clear; the palette lists a colour per value.',
  settings: [
    { key: 'cols', label: 'Columns', value: 48, min: 2, max: 512, step: 1 },
    { key: 'rows', label: 'Rows', value: 48, min: 2, max: 512, step: 1 },
    { key: 'colors', label: 'Colour of each value (0, 1, 2…; none = clear)', value: DEFAULT_GRID_COLORS },
    { key: 'smooth', label: 'Soft edges (blend neighbouring cells)', value: false },
  ],
  methods: [
    'setCell(col, row, value)', 'getCell(col, row) (-1 outside)', 'fillCells(col0, row0, col1, row1, value)', 'replaceCells(from, to)',
    'countCells(value)', 'cellCounts()', 'clearGrid(value?)', 'claimEnclosed(owner, trail?) -> { claimed, from }',
    'cellAt(point) -> [col, row] | null', 'cellCenter(col, row) -> [x,y,z]', 'cellSize()', 'gridCols()', 'gridRows()',
    'setPalette(["none", "#FF4F6A", ...])', 'setCellColor(value, "#hex")',
  ],
  create(me, s) {
    const grid = new CellGrid(num(s.cols, 48), num(s.rows, 48));
    let palette = paletteOf(str(s.colors, DEFAULT_GRID_COLORS));
    const frame = () => {
      const sp = me.built.obj.sprite, sc = me.scale, p = me.position;
      return { x: p[0], y: p[1], w: (sp?.width ?? 1) * Math.abs(sc[0]), h: (sp?.height ?? 1) * Math.abs(sc[1]) };
    };
    const methods = cellGridMethods(grid, frame);
    let drawn = -1;
    const redraw = () => { drawn = -1; };
    const api = {
      ...methods,
      setPalette: (list: unknown) => { palette = paletteOf(list); redraw(); },
      setCellColor: (v: number, hex: string) => {
        const i = Math.max(0, Math.min(255, Math.floor(Number(v) || 0)));
        while (palette.length <= i) palette.push([0, 0, 0, 0]);
        palette[i] = parseCellColor(hex); redraw();
      },
    };
    const app = (me.entity as unknown as { _app?: pc.AppBase })._app;
    const device = app?.graphicsDevice;
    const quad = me.built.visual ?? me.entity;
    if (!device || !quad.render) return { api };
    const smooth = !!s.smooth;
    const tex = new pc.Texture(device, {
      width: grid.cols, height: grid.rows, format: pc.PIXELFORMAT_RGBA8, mipmaps: false,
      minFilter: smooth ? pc.FILTER_LINEAR : pc.FILTER_NEAREST, magFilter: smooth ? pc.FILTER_LINEAR : pc.FILTER_NEAREST,
      addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE, name: 'paint-grid',
    });
    // The grid gets its own material: the cells are the colour and the opacity.
    const mats: pc.StandardMaterial[] = [];
    for (const mi of quad.render.meshInstances) {
      const m = (mi.material as pc.StandardMaterial).clone();
      OWN_MATERIALS.add(m);
      m.useLighting = false;
      m.diffuse.set(0, 0, 0);
      m.emissive.set(1, 1, 1);
      m.emissiveMap = tex;
      m.opacityMap = tex;
      m.opacityMapChannel = 'a';
      m.blendType = pc.BLEND_NORMAL;
      m.depthWrite = false;
      m.update();
      mi.material = m;
      mats.push(m);
    }
    materialsChanged(quad);
    const paint = () => {
      if (drawn === grid.version) return;
      drawn = grid.version;
      const px = tex.lock() as Uint8Array;
      paintPixels(grid, palette, px);
      tex.unlock();
    };
    paint();
    return {
      api,
      update() { paint(); },
      destroy() { try { tex.destroy(); for (const m of mats) m.destroy(); } catch { /* app already gone */ } },
    };
  },
};
