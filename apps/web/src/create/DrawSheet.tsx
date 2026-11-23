import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  DRAWING_COLOUR_KEYS,
  DRAWING_COLOUR_WORDS,
  DRAWING_LOOKS,
  DRAWING_PALETTE,
  DRAWING_SIZES,
  DRAWING_TYPE,
  TRANSPARENT,
  blankDrawing,
  dataUrlBytesOf,
  decodeDrawing,
  drawingDataUrl,
  drawingPixelsOf,
  encodeDrawing,
  newPhotoId,
  quantizeToPalette,
  type DrawingPixels,
} from '@sap/shared';
import { mediaCrossOrigin, mediaUrl } from '../media/media';
import { UndoIcon } from './paintIcons';
import type { PhotoCheck } from './photoCheck';
import { EraserIcon, FillIcon, GridIcon, MirrorIcon, PencilIcon } from './photoIcons';
import { DRAW_COPY } from './photoRules';
import { PHOTO_RECORD_VERSION, type PhotoRecord } from './photos';
import {
  beginStroke,
  canRedoPixels,
  canUndoPixels,
  cellAt,
  clearDrawing,
  endStroke,
  floodFill,
  isBlank,
  lookIndexes,
  lookOfIndex,
  lookOfUrl,
  moveCursor,
  paint,
  paintLine,
  pixelHistoryOf,
  pushPixels,
  redoPixels,
  resizeDrawing,
  strokeTo,
  undoPixels,
  type Cell,
  type PixelHistory,
  type PixelTool,
} from './pixelArt';

/**
 * v1.2 step 6 (`crdraw0`), Draw it yourself: the pixel tool, a sheet over the editor (its own lazy chunk) for one
 * picture slot of one draft. A 32 by 32 canvas (64 by 64 as an option), only the library's colours (one look at a
 * time) and see-through; Pencil, Eraser and Fill, Mirror (the cell across the middle too), Clear, Undo and Redo, a
 * grid. Start from a blank canvas or from the slot's current picture (the library's, brought onto the palette; a
 * drawing opens as itself, to edit again).
 *
 * The canvas is the editor's, not a game: it takes every drag of ONE finger (`touch-action: none` on the canvas
 * only, so nothing scrolls or zooms under the finger while the rest of the sheet keeps its scroll); a second finger
 * is ignored. The keyboard and screen readers get a cursor: the arrow keys move it (Shift by 4, Home and End), Space
 * or Enter uses the tool there, and a polite line says where the cursor is and what colour is under it.
 *
 * Use this drawing: the tool's PNG (`@sap/shared` `encodeDrawing`: palette only, the same bytes for the same pixels)
 * goes into the device's photo store as a drawing. With a `check` (an account of 13 and over) it is screened first,
 * exactly like a photo: approved, the record carries its bucket key; refused, one calm line and nothing is placed;
 * unavailable, placed on this device only. Without one (a guest) it stays on this device.
 *
 * Modal like the photo tool: rendered in `document.body`, the app behind it `inert`, keys aimed at the app stop,
 * Escape and Cancel close it, focus returns to the opener.
 */
export interface DrawSlot {
  id: string;
  label: string;
}

export interface DrawSheetProps {
  slot: DrawSlot;
  /** The draft the drawing is for (kept with the record). */
  creation: string;
  /** The slot's current picture: a drawing to edit again (its data URL), or a library picture's path (a base to start from). */
  current?: { drawing?: string; picture?: string };
  onUse: (record: PhotoRecord) => void;
  onCancel: () => void;
  /** The picture check (an account of 13 and over); none keeps the drawing on this device. */
  check?: PhotoCheck | null;
  /** Dev and design-lint builds: opens on a drawn sample with Mirror on. */
  seed?: boolean;
  /** Tests: a picture's RGBA at `size` by `size` (the browser's decoder and a canvas by default). */
  rasterize?: (url: string, size: number) => Promise<Uint8ClampedArray | null>;
  newId?: () => string;
}

/** A picture (a library SVG from the media origin) drawn at `size` by `size`, contained, and read back. */
export async function rasterizePicture(url: string, size: number): Promise<Uint8ClampedArray | null> {
  const src = mediaUrl(url);
  const img = new Image();
  const cross = mediaCrossOrigin(src);
  if (cross) img.crossOrigin = cross;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('the picture did not load'));
    img.src = src;
  });
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  const w = img.naturalWidth || size;
  const h = img.naturalHeight || size;
  const k = Math.min(size / w, size / h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, (size - w * k) / 2, (size - h * k) / 2, w * k, h * k);
  return g.getImageData(0, 0, size, size).data;
}

/** A colour's words for a screen reader: its look and role ("Neon main"), or see-through. */
export function colourName(index: number): string {
  if (index === TRANSPARENT) return DRAW_COPY.empty_cell;
  const colour = DRAWING_PALETTE[index];
  for (const look of DRAWING_LOOKS) {
    const at = colour ? look.colours.indexOf(colour) : -1;
    const key = DRAWING_COLOUR_KEYS[at];
    if (key) return `${look.label} ${DRAWING_COLOUR_WORDS[key]}`;
  }
  return DRAW_COPY.empty_cell;
}

/** A drawing from its data URL, or null when it is not one. */
export function drawingOf(data: string | undefined): DrawingPixels | null {
  const bytes = dataUrlBytesOf(data);
  if (!bytes) return null;
  const decoded = decodeDrawing(bytes);
  return 'problem' in decoded ? null : drawingPixelsOf(decoded);
}

/** The dev and lint seed: a round face, drawn with Mirror on (its left half mirrored). */
export function seedDrawing(): DrawingPixels {
  const size = 32;
  const [skin, shade, ink, light] = [2, 3, 7, 8].map((i) => lookIndexes('candy')[i] ?? 0) as [number, number, number, number];
  let d = blankDrawing(size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.hypot(x - 15.5, y - 16.5);
      if (r < 12.5) d = paint(d, { x, y }, r > 11 ? shade : skin);
    }
  }
  for (const [x, y] of [[11, 13], [11, 14], [12, 13], [12, 14]] as const) d = paint(d, { x, y }, ink, true);
  d = paint(d, { x: 12, y: 13 }, light, true);
  for (let x = 11; x <= 15; x += 1) d = paint(d, { x, y: x === 11 ? 20 : 21 }, ink, true);
  return d;
}

const TOOL_ICONS = { pencil: PencilIcon, eraser: EraserIcon, fill: FillIcon } as const;
const TOOL_WORDS: Readonly<Record<PixelTool, string>> = { pencil: DRAW_COPY.pencil, eraser: DRAW_COPY.eraser, fill: DRAW_COPY.fill };
/** The canvas's own pixels: every cell this many (CSS scales it to the sheet). */
const CANVAS_PX = 384;

/** The sheet's colours for the canvas: the paper tokens for see-through, the ink for the grid and cursor. */
function tokenColours(): { light: string; dark: string; ink: string; white: string } {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return { light: read('--color-paper-3', 'white'), dark: read('--color-paper-2', 'silver'), ink: read('--color-ink', 'black'), white: read('--color-white', 'white') };
}

export function DrawSheet({ slot, creation, current, onUse, onCancel, check = null, seed = false, rasterize = rasterizePicture, newId = newPhotoId }: DrawSheetProps) {
  const titleId = useId();
  const lineId = useId();
  const hintId = useId();
  const sayId = useId();
  const lookId = useId();
  const opened = useMemo(() => (seed ? seedDrawing() : drawingOf(current?.drawing)), [seed, current?.drawing]);
  const [history, setHistory] = useState<PixelHistory>(() => pixelHistoryOf(opened ?? blankDrawing()));
  const drawing = history.present;
  const size = drawing.width;
  const [tool, setTool] = useState<PixelTool>('pencil');
  const [look, setLook] = useState(() => lookOfUrl(current?.picture) ?? (opened ? lookOfIndex(opened.pixels.find((p) => p >= 0) ?? 0) : 'neon'));
  const [colour, setColour] = useState(() => lookIndexes(look)[2] ?? 0);
  const [mirror, setMirror] = useState(seed);
  const [grid, setGrid] = useState(true);
  const [start, setStart] = useState<'blank' | 'picture' | 'drawing'>(opened && !seed ? 'drawing' : 'blank');
  const [cursor, setCursor] = useState<Cell>({ x: Math.floor(size / 2), y: Math.floor(size / 2) });
  const [keyboard, setKeyboard] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [refused, setRefused] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const panel = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<{ id: number; last: Cell } | null>(null);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const toolColour = tool === 'eraser' ? TRANSPARENT : colour;

  // Modal: the app behind is inert; keys aimed at it stop here; Escape closes the sheet from anywhere. Focus goes into
  // the sheet (the canvas) on open, and back to the opener on close once the app is live again (an inert opener
  // cannot take it).
  useEffect(() => {
    canvas.current?.focus({ preventScroll: true });
    const app = document.querySelector('.app');
    const wasInert = app?.hasAttribute('inert') ?? false;
    app?.setAttribute('inert', '');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        cancel.current();
        return;
      }
      if (!(event.target instanceof Node && panel.current?.contains(event.target))) event.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (!wasInert) app?.removeAttribute('inert');
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // The canvas: see-through as the paper checkerboard, the pixels, the grid, the mirror line, the keyboard's cursor.
  useLayoutEffect(() => {
    const target = canvas.current;
    const g = target?.getContext('2d');
    if (!target || !g) return;
    const { light, dark, ink, white } = tokenColours();
    const cell = CANVAS_PX / size;
    g.clearRect(0, 0, CANVAS_PX, CANVAS_PX);
    const tile = cell * Math.max(1, Math.round(size / 16));
    for (let y = 0; y < CANVAS_PX; y += tile) for (let x = 0; x < CANVAS_PX; x += tile) {
      g.fillStyle = (x / tile + y / tile) % 2 === 0 ? light : dark;
      g.fillRect(x, y, tile, tile);
    }
    for (let i = 0; i < drawing.pixels.length; i += 1) {
      const index = drawing.pixels[i] ?? TRANSPARENT;
      const fill = index >= 0 ? DRAWING_PALETTE[index] : undefined;
      if (!fill) continue;
      g.fillStyle = fill;
      g.fillRect((i % size) * cell, Math.floor(i / size) * cell, cell, cell);
    }
    if (grid) {
      g.save();
      g.globalAlpha = 0.18;
      g.strokeStyle = ink;
      g.lineWidth = 1;
      g.beginPath();
      for (let k = 1; k < size; k += 1) {
        g.moveTo(k * cell + 0.5, 0);
        g.lineTo(k * cell + 0.5, CANVAS_PX);
        g.moveTo(0, k * cell + 0.5);
        g.lineTo(CANVAS_PX, k * cell + 0.5);
      }
      g.stroke();
      g.restore();
    }
    if (mirror) {
      g.save();
      g.strokeStyle = ink;
      g.lineWidth = 2;
      g.setLineDash([6, 6]);
      g.beginPath();
      g.moveTo(CANVAS_PX / 2, 0);
      g.lineTo(CANVAS_PX / 2, CANVAS_PX);
      g.stroke();
      g.restore();
    }
    if (keyboard) {
      g.save();
      g.lineWidth = 3;
      g.strokeStyle = white;
      g.strokeRect(cursor.x * cell + 1.5, cursor.y * cell + 1.5, cell - 3, cell - 3);
      g.lineWidth = 2;
      g.strokeStyle = ink;
      g.strokeRect(cursor.x * cell - 1, cursor.y * cell - 1, cell + 2, cell + 2);
      g.restore();
    }
  }, [drawing, size, grid, mirror, keyboard, cursor]);

  const change = (next: (h: PixelHistory) => PixelHistory) => {
    setSay(null);
    setRefused(false);
    setHistory(next);
  };
  /** The tool at one cell, as a whole step (a tap, a key, a fill). */
  const applyAt = (cell: Cell) => change((h) => pushPixels(h, tool === 'fill' ? floodFill(h.present, cell, colour, mirror) : paint(h.present, cell, toolColour, mirror)));

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.isPrimary === false || checking || stroke.current) return;
    const cell = cellAt(event.currentTarget.getBoundingClientRect(), size, event.clientX, event.clientY);
    if (!cell) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setKeyboard(false);
    setCursor(cell);
    if (tool === 'fill') {
      applyAt(cell);
      return;
    }
    stroke.current = { id: event.pointerId, last: cell };
    change((h) => {
      const begun = beginStroke(h);
      return strokeTo(begun, paint(begun.present, cell, toolColour, mirror));
    });
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const now = stroke.current;
    if (!now || now.id !== event.pointerId) return;
    const cell = cellAt(event.currentTarget.getBoundingClientRect(), size, event.clientX, event.clientY);
    if (!cell || (cell.x === now.last.x && cell.y === now.last.y)) return;
    const from = now.last;
    now.last = cell;
    setHistory((h) => strokeTo(h, paintLine(h.present, from, cell, toolColour, mirror)));
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (stroke.current?.id !== event.pointerId) return;
    stroke.current = null;
    setHistory(endStroke);
  };

  const onCanvasKey = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    const moved = moveCursor(cursor, event.key, size, event.shiftKey);
    if (moved) {
      event.preventDefault();
      setKeyboard(true);
      setCursor(moved);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      setKeyboard(true);
      applyAt(cursor);
    }
  };

  /** Start again: blank, or from the slot's current picture brought onto the palette (one step, undoable). */
  const startFrom = async (from: 'blank' | 'picture') => {
    setStart(from);
    if (from === 'blank') {
      change((h) => pushPixels(h, clearDrawing(h.present)));
      return;
    }
    if (!current?.picture) return;
    setBusy(true);
    try {
      const rgba = await rasterize(current.picture, size);
      if (!live.current) return;
      if (!rgba) throw new Error('no pixels');
      const among = lookIndexes(lookOfUrl(current.picture) ?? look);
      change((h) => pushPixels(h, quantizeToPalette(rgba, size, size, among)));
    } catch {
      if (live.current) setSay(DRAW_COPY.empty);
    } finally {
      if (live.current) setBusy(false);
    }
  };

  const setSize = (next: number) => {
    if (next === size) return;
    change((h) => pushPixels(h, resizeDrawing(h.present, next)));
    setCursor((c) => ({ x: Math.min(next - 1, Math.floor((c.x * next) / size)), y: Math.min(next - 1, Math.floor((c.y * next) / size)) }));
  };

  const use = async () => {
    if (checking) return;
    if (isBlank(drawing)) {
      setSay(DRAW_COPY.empty);
      return;
    }
    const bytes = encodeDrawing(drawing);
    const record: PhotoRecord = { v: PHOTO_RECORD_VERSION, id: newId(), creation, slot: slot.id, type: DRAWING_TYPE, data: drawingDataUrl(bytes), bytes: bytes.length, width: drawing.width, height: drawing.height, drawing: true };
    if (!check) {
      onUse(record);
      return;
    }
    setChecking(true);
    setRefused(false);
    setSay(null);
    const result = await check({ type: DRAWING_TYPE, data: record.data });
    if (!live.current) return;
    setChecking(false);
    if (result.verdict === 'refused') {
      setRefused(true);
      return;
    }
    onUse(result.verdict === 'approved' ? { ...record, key: result.key } : record);
  };

  const swatches = lookIndexes(look);
  const under = drawing.pixels[cursor.y * size + cursor.x] ?? TRANSPARENT;

  return createPortal(
    <div
      className="sheet draw-sheet"
      data-testid="draw-sheet"
      data-size={size}
      data-painted={drawing.pixels.reduce((n, p) => (p === TRANSPARENT ? n : n + 1), 0)}
      data-tool={tool}
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel.current();
      }}
    >
      <section ref={panel} className="sheet__panel draw diecut" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={lineId} aria-busy={busy || checking} onKeyDown={(event) => event.stopPropagation()}>
        <h2 className="sheet__title" id={titleId}>
          {DRAW_COPY.title}
        </h2>
        <p className="photo__line" id={lineId}>
          {DRAW_COPY.line(slot.label)}
        </p>

        <canvas
          ref={canvas}
          className="draw__canvas"
          width={CANVAS_PX}
          height={CANVAS_PX}
          tabIndex={0}
          role="application"
          aria-roledescription="drawing canvas"
          aria-label={DRAW_COPY.canvas(slot.label)}
          aria-describedby={hintId}
          data-testid="draw-canvas"
          data-mirror={mirror ? 'true' : 'false'}
          data-grid={grid ? 'true' : 'false'}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onKeyDown={onCanvasKey}
          onBlur={() => setKeyboard(false)}
        />
        <p className="photo__hint" id={hintId}>
          {DRAW_COPY.hint}
        </p>
        <p className="visually-hidden" aria-live="polite" data-testid="draw-cursor">
          {keyboard ? DRAW_COPY.cursor(cursor.x, cursor.y, colourName(under)) : ''}
        </p>

        <div className="draw__tools" role="group" aria-label={DRAW_COPY.tools}>
          {(['pencil', 'eraser', 'fill'] as const).map((id) => {
            const Icon = TOOL_ICONS[id];
            return (
              <button key={id} type="button" className="mood draw__tool" aria-pressed={tool === id} data-testid="draw-tool" data-tool={id} onClick={() => setTool(id)}>
                <Icon width={20} height={20} />
                {TOOL_WORDS[id]}
              </button>
            );
          })}
          <button type="button" className="mood draw__tool" aria-pressed={mirror} data-testid="draw-mirror" onClick={() => setMirror((on) => !on)}>
            <MirrorIcon width={20} height={20} />
            {DRAW_COPY.mirror}
          </button>
          <button type="button" className="mood draw__tool" aria-pressed={grid} data-testid="draw-grid" onClick={() => setGrid((on) => !on)}>
            <GridIcon width={20} height={20} />
            {DRAW_COPY.grid}
          </button>
        </div>
        <div className="photo__row">
          <button type="button" className="btn btn--ghost photo__small draw__step" data-testid="draw-undo" disabled={!canUndoPixels(history)} onClick={() => change(undoPixels)}>
            <UndoIcon />
            {DRAW_COPY.undo}
          </button>
          <button type="button" className="btn btn--ghost photo__small draw__step" data-testid="draw-redo" disabled={!canRedoPixels(history)} onClick={() => change(redoPixels)}>
            <UndoIcon className="paint__redo" />
            {DRAW_COPY.redo}
          </button>
          <button type="button" className="btn btn--ghost photo__small" data-testid="draw-clear" disabled={isBlank(drawing)} onClick={() => change((h) => pushPixels(h, clearDrawing(h.present)))}>
            {DRAW_COPY.clear}
          </button>
        </div>

        <div className="draw__colours">
          <div className="draw__look">
            <label className="photo__label" htmlFor={lookId}>
              {DRAW_COPY.colourLook}
            </label>
            <select
              id={lookId}
              className="create__select"
              value={look}
              data-testid="draw-look"
              onChange={(event) => {
                const next = event.target.value;
                setLook(next);
                if (colour !== TRANSPARENT && !lookIndexes(next).includes(colour)) setColour(lookIndexes(next)[2] ?? 0);
              }}
            >
              {DRAWING_LOOKS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
          <div className="draw__swatches" role="group" aria-label={DRAW_COPY.colours}>
            <button type="button" className="draw__swatch draw__swatch--clear" aria-pressed={colour === TRANSPARENT} aria-label={DRAW_COPY.clearColour} title={DRAW_COPY.clearColour} data-testid="draw-swatch" data-colour="clear" onClick={() => setColour(TRANSPARENT)} />
            {swatches.map((index) => (
              <button
                key={index}
                type="button"
                className="draw__swatch"
                aria-pressed={colour === index}
                aria-label={colourName(index)}
                title={colourName(index)}
                data-testid="draw-swatch"
                data-colour={DRAWING_PALETTE[index]}
                style={{ '--swatch': DRAWING_PALETTE[index] } as CSSProperties}
                onClick={() => {
                  setColour(index);
                  if (tool === 'eraser') setTool('pencil');
                }}
              />
            ))}
          </div>
        </div>

        <div className="draw__setup">
          <p className="photo__label" id={`${titleId}-start`}>
            {DRAW_COPY.start}
          </p>
          <div className="photo__modes" role="group" aria-labelledby={`${titleId}-start`}>
            <button type="button" className="mood" aria-pressed={start === 'blank'} data-testid="draw-start" data-start="blank" onClick={() => void startFrom('blank')}>
              {DRAW_COPY.blank}
            </button>
            {current?.picture ? (
              <button type="button" className="mood" aria-pressed={start === 'picture'} aria-disabled={busy ? 'true' : undefined} data-testid="draw-start" data-start="picture" onClick={() => void startFrom('picture')}>
                {DRAW_COPY.picture}
              </button>
            ) : null}
          </div>
          <p className="photo__label" id={`${titleId}-size`}>
            {DRAW_COPY.size}
          </p>
          <div className="photo__modes" role="group" aria-labelledby={`${titleId}-size`}>
            {DRAWING_SIZES.map((option) => (
              <button key={option} type="button" className="mood" aria-pressed={size === option} data-testid="draw-size" data-size={option} onClick={() => setSize(option)}>
                {DRAW_COPY.sizeLabel(option)}
              </button>
            ))}
          </div>
        </div>

        <p className="photo__note">{check ? DRAW_COPY.checked : DRAW_COPY.device}</p>
        {say ? (
          <p className="create__error" id={sayId} role="alert" data-testid="draw-say">
            {say}
          </p>
        ) : null}
        {checking || refused ? (
          <p className="photo__note photo__verdict" role="status" data-testid="draw-check" data-state={checking ? 'checking' : 'refused'}>
            {checking ? DRAW_COPY.checking : DRAW_COPY.refused}
          </p>
        ) : null}

        <div className="photo__actions">
          <button type="button" className="btn btn--primary photo__use" data-testid="draw-use" aria-disabled={checking || busy ? 'true' : undefined} aria-describedby={say ? sayId : undefined} onClick={() => void use()}>
            {DRAW_COPY.place}
          </button>
          <button type="button" className="btn btn--ghost photo__cancel" data-testid="draw-cancel" onClick={() => cancel.current()}>
            {DRAW_COPY.cancel}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
