import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { createPortal } from 'react-dom';
import { newPhotoId } from '@sap/shared';
import { autoMask, createMaskHistory, cutPixels, featherAlpha, initialMask, seedPixels, tapMask, type MaskHistory, type Pixels } from './cutout';
import { BOX_MAX_PX, FILE_MAX_BYTES, boxToImage, centreCrop, clampCrop, containedBox, cropRect, encodeWithin, outputSize, panCrop, workingSize, zoomCrop, ZOOM_MAX, type Crop, type Encoded, type Rect, type Size } from './photoMath';
import type { PhotoCheck } from './photoCheck';
import { PHOTO_COPY, consentGate } from './photoRules';
import { PHOTO_RECORD_VERSION, type PhotoRecord } from './photos';

/**
 * The photo tool (step 36, `engphot`): a sheet over the editor, its own lazy chunk with the cut-out code
 * (`cutout.ts`), so nothing of it loads until a creator opens it. For one picture slot of one draft:
 *
 * 1. Take a photo (`<input type=file accept="image/*" capture>`: the camera on a phone) or pick a picture.
 *    The file is read here only, never uploaded: decoded, its orientation applied, downscaled to the
 *    working size (`WORKING_MAX_PX`).
 * 2. Frame it to the slot's aspect (the manifest's size): drag to place it, pinch, the wheel or the Zoom
 *    slider to zoom; arrow keys and + / - on the focused box. This is the editor, not a game: the box
 *    takes every drag (`touch-action: none`); the feed's gestures are untouched.
 * 3. Optionally cut the background on the device (`cutout.ts`): Remove the background, or Erase and tap a
 *    colour; the result shows over a checkerboard, with Undo.
 * 4. The consent gate before the picture is placed: one line, a required box ("This is me, my pet or my
 *    stuff, or I have permission from the people in it"), and the reminder that pictures are checked before
 *    a game can be shared. Nothing about the answer is stored (the picture in the draft is the only record).
 * 5. Use this picture: the frame is drawn at the slot's output size (`outputSize`) and encoded WebP (PNG
 *    where the browser has no WebP encoder) under 200 KB (`encodeWithin`); `onUse` gets the record for the
 *    device's photo store. The canvas re-draw drops the camera's metadata (place, time, device).
 * 6. Step 37: with a `check`, the encoded picture is screened first ("Checking the picture"): approved, the
 *    record carries its bucket key; refused, one calm line and the sheet stays; unavailable, placed on this
 *    device only.
 *
 * Modal like the report sheet: rendered in `document.body`, the app behind it `inert`, keys stop at it,
 * Escape, the scrim and Cancel close it, focus returns to the opener.
 */
export interface PhotoSlot {
  id: string;
  label: string;
  /** The manifest's size for the slot (its aspect and output size). */
  size: Size;
}

export interface PhotoSheetProps {
  slot: PhotoSlot;
  /** The draft the picture is for (kept with the record). */
  creation: string;
  onUse: (record: PhotoRecord) => void;
  onCancel: () => void;
  /** Dev and design-lint builds: opens on a drawn test picture, its background cut. */
  seed?: boolean;
  /** Tests: a file to pixels (the browser's decoder by default). */
  decode?: (file: File) => Promise<Pixels>;
  /** Tests: the framed, cut picture to an encoded one (a canvas by default). */
  encode?: (picture: Pixels, alpha: Uint8ClampedArray, rect: Rect, out: Size) => Encoded | null;
  newId?: () => string;
  /**
   * Step 37: the check before a picture can be shared (`photoCheck.ts`; the editor passes the app's). Use
   * this picture sends it after the consent box: approved, the record carries its bucket key; refused, one
   * calm line and nothing is placed; unavailable (offline, a failure, no check at all), the picture is
   * placed on this device only, as in step 36.
   */
  check?: PhotoCheck | null;
}

class PhotoProblem extends Error {}

/** Reads a picture file on the device: its orientation applied, downscaled to the working size. */
export async function decodePicture(file: File): Promise<Pixels> {
  if (file.type && !file.type.startsWith('image/')) throw new PhotoProblem(PHOTO_COPY.notPicture);
  if (file.size > FILE_MAX_BYTES) throw new PhotoProblem(PHOTO_COPY.tooBig);
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    source = await new Promise<HTMLImageElement>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new PhotoProblem(PHOTO_COPY.unreadable));
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new PhotoProblem(PHOTO_COPY.notPicture));
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }
  const size = workingSize(source.width, source.height);
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new PhotoProblem(PHOTO_COPY.unreadable);
  ctx.drawImage(source, 0, 0, size.w, size.h);
  if ('close' in source) source.close();
  const image = ctx.getImageData(0, 0, size.w, size.h);
  return { width: size.w, height: size.h, data: image.data };
}

/** The cut picture as a canvas at the working size (what the box and the output draw from). */
function cutCanvas(picture: Pixels, alpha: Uint8ClampedArray, into?: HTMLCanvasElement | null): HTMLCanvasElement | null {
  const canvas = into ?? document.createElement('canvas');
  canvas.width = picture.width;
  canvas.height = picture.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(cutPixels(picture, alpha), picture.width, picture.height), 0, 0);
  return canvas;
}

/** The framed picture drawn at the output size and encoded under 200 KB. */
function encodeOnCanvas(picture: Pixels, alpha: Uint8ClampedArray, rect: Rect, out: Size): Encoded | null {
  const source = cutCanvas(picture, alpha);
  if (!source) return null;
  return encodeWithin((type, quality, scale) => {
    const w = Math.max(8, Math.round(out.w * scale));
    const h = Math.max(8, Math.round(out.h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { data: '', width: w, height: h };
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, w, h);
    return { data: canvas.toDataURL(type, quality), width: w, height: h };
  });
}

/** The checkerboard's two colours: the sheet's paper tokens. */
function checkerColours(): [string, string] {
  const style = getComputedStyle(document.documentElement);
  return [style.getPropertyValue('--color-paper-3').trim() || 'white', style.getPropertyValue('--color-paper-2').trim() || 'silver'];
}

/** A tap moves less than this (CSS px) between down and up. */
const TAP_SLOP_PX = 8;
const KEY_PAN_PX = 16;
const KEY_ZOOM_STEP = 0.1;

export function PhotoSheet({ slot, creation, onUse, onCancel, seed = false, decode = decodePicture, encode = encodeOnCanvas, newId = newPhotoId, check = null }: PhotoSheetProps) {
  const titleId = useId();
  const lineId = useId();
  const zoomId = useId();
  const sayId = useId();
  const hintId = useId();
  const aspect = slot.size.w / slot.size.h;
  const out = useMemo(() => outputSize(slot.size), [slot.size]);
  // The box's canvas: the slot's shape at `BOX_MAX_PX` on its longest side (CSS fits it to the sheet).
  const boxSize = useMemo<Size>(() => {
    const scale = BOX_MAX_PX / Math.max(out.w, out.h);
    return { w: Math.max(1, Math.round(out.w * scale)), h: Math.max(1, Math.round(out.h * scale)) };
  }, [out]);

  const [picture, setPicture] = useState<Pixels | null>(null);
  const [crop, setCrop] = useState<Crop>({ zoom: 1, cx: 0, cy: 0 });
  const [mode, setMode] = useState<'move' | 'erase'>('move');
  const [consent, setConsent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Step 37: the check of this picture is running; the check said no (to this picture).
  const [checking, setChecking] = useState(false);
  const [refused, setRefused] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const [cutVersion, setCutVersion] = useState(0);
  const history = useRef<MaskHistory | null>(null);
  const alpha = useRef<Uint8ClampedArray | null>(null);
  const cut = useRef<HTMLCanvasElement | null>(null);
  const box = useRef<HTMLCanvasElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));

  /** A new picture: framed in the middle, nothing cut, history from there. */
  const open = (next: Pixels) => {
    const mask = initialMask(next);
    history.current = createMaskHistory(mask);
    alpha.current = featherAlpha(mask, next.width, next.height);
    cut.current = null;
    setPicture(next);
    setCrop(centreCrop({ w: next.width, h: next.height }));
    setMode('move');
    setProblem(null);
    setSay(null);
    setRefused(false);
    setCutVersion((v) => v + 1);
  };

  /** A changed cut (a removal, a tap, Undo). */
  const recut = (next: Uint8Array | null) => {
    const h = history.current;
    if (!h || !picture) return;
    if (next && !h.push(next)) return;
    const mask = h.current();
    alpha.current = featherAlpha(mask, picture.width, picture.height);
    cut.current = null;
    setCutVersion((v) => v + 1);
  };

  // The seed (dev and lint builds): a drawn picture, its background already cut.
  useEffect(() => {
    if (!seed) return;
    const next = seedPixels();
    open(next);
    const mask = autoMask(next, initialMask(next));
    history.current?.push(mask);
    alpha.current = featherAlpha(mask, next.width, next.height);
    setCutVersion((v) => v + 1);
    // Once, on open.
  }, [seed]);

  // Modal: the app behind is inert, and keys stop at the sheet (Escape closes it). Focus into the sheet on open; back
  // to the opener (the editor's "Use your own picture") on close, once the app is live again (v1.2 step 6: the
  // focus went nowhere while the app was still inert).
  useEffect(() => {
    first.current?.focus({ preventScroll: true });
    const app = document.querySelector('.app');
    const wasInert = app?.hasAttribute('inert') ?? false;
    app?.setAttribute('inert', '');
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key !== 'Escape') return;
      event.preventDefault();
      cancel.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (!wasInert) app?.removeAttribute('inert');
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // The box: the checkerboard, then the framed, cut picture.
  useLayoutEffect(() => {
    const canvas = box.current;
    if (!canvas || !picture || !alpha.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    cut.current ??= cutCanvas(picture, alpha.current);
    const [light, dark] = checkerColours();
    const cell = Math.max(8, Math.round(canvas.width / 18));
    for (let y = 0; y < canvas.height; y += cell) {
      for (let x = 0; x < canvas.width; x += cell) {
        ctx.fillStyle = (x / cell + y / cell) % 2 === 0 ? light : dark;
        ctx.fillRect(x, y, cell, cell);
      }
    }
    if (!cut.current) return;
    const rect = cropRect({ w: picture.width, h: picture.height }, aspect, crop);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cut.current, rect.x, rect.y, rect.w, rect.h, 0, 0, canvas.width, canvas.height);
  }, [picture, crop, cutVersion, aspect]);

  const image = picture ? { w: picture.width, h: picture.height } : null;

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (!chosen) return;
    setBusy(true);
    setProblem(null);
    try {
      open(await decode(chosen));
    } catch (error) {
      setProblem(error instanceof PhotoProblem ? error.message : PHOTO_COPY.unreadable);
    } finally {
      setBusy(false);
    }
  };

  // Pointers on the box: one finger drags (Move) or taps (Erase), two pinch; the wheel zooms.
  const pointers = useRef(new Map<number, { x: number; y: number; startX: number; startY: number }>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const contentOf = (canvas: HTMLCanvasElement) => {
    const bounds = canvas.getBoundingClientRect();
    return { bounds, content: containedBox(bounds, { w: canvas.width, h: canvas.height }) };
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!image) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      if (a && b) pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: crop.zoom };
    }
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const was = pointers.current.get(event.pointerId);
    if (!was || !image) return;
    const dx = event.clientX - was.x;
    const dy = event.clientY - was.y;
    pointers.current.set(event.pointerId, { ...was, x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b || pinch.current.distance <= 0) return;
      const ratio = Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.distance;
      setCrop((c) => zoomCrop(image, aspect, c, pinch.current ? pinch.current.zoom * ratio : c.zoom));
      return;
    }
    if (mode !== 'move') return;
    const { content } = contentOf(event.currentTarget);
    setCrop((c) => panCrop(image, aspect, c, dx, dy, content.w));
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const was = pointers.current.get(event.pointerId);
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (!was || !image || !picture || mode !== 'erase' || event.type !== 'pointerup') return;
    if (Math.hypot(event.clientX - was.startX, event.clientY - was.startY) > TAP_SLOP_PX) return;
    const { bounds, content } = contentOf(event.currentTarget);
    const at = boxToImage(image, aspect, crop, event.clientX - bounds.left - content.x, event.clientY - bounds.top - content.y, { w: content.w, h: content.h });
    const mask = history.current?.current();
    if (at && mask) recut(tapMask(picture, mask, at.x, at.y));
  };
  const onWheel = (event: ReactWheelEvent<HTMLCanvasElement>) => {
    if (!image) return;
    setCrop((c) => zoomCrop(image, aspect, c, c.zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1)));
  };
  const onBoxKey = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    if (!image) return;
    const width = event.currentTarget.getBoundingClientRect().width || boxSize.w;
    const pan = (dx: number, dy: number) => setCrop((c) => panCrop(image, aspect, c, dx, dy, width));
    const keys: Record<string, () => void> = {
      ArrowLeft: () => pan(KEY_PAN_PX, 0),
      ArrowRight: () => pan(-KEY_PAN_PX, 0),
      ArrowUp: () => pan(0, KEY_PAN_PX),
      ArrowDown: () => pan(0, -KEY_PAN_PX),
      '+': () => setCrop((c) => zoomCrop(image, aspect, c, c.zoom + KEY_ZOOM_STEP)),
      '=': () => setCrop((c) => zoomCrop(image, aspect, c, c.zoom + KEY_ZOOM_STEP)),
      '-': () => setCrop((c) => zoomCrop(image, aspect, c, c.zoom - KEY_ZOOM_STEP)),
    };
    const run = keys[event.key];
    if (!run) return;
    event.preventDefault();
    run();
  };

  const removeBackground = () => {
    const mask = history.current?.current();
    if (picture && mask) recut(autoMask(picture, mask));
  };
  const undo = () => {
    if (history.current?.undo()) recut(null);
  };

  const gate = consentGate({ picture: picture !== null, consent });
  const use = async () => {
    if (checking) return;
    if (!gate.ok) {
      setSay(gate.say);
      return;
    }
    if (!picture || !image || !alpha.current) return;
    setBusy(true);
    const rect = cropRect(image, aspect, clampCrop(image, aspect, crop));
    const encoded = encode(picture, alpha.current, rect, out);
    setBusy(false);
    if (!encoded) {
      setProblem(PHOTO_COPY.tooHeavy);
      return;
    }
    const record: PhotoRecord = { v: PHOTO_RECORD_VERSION, id: newId(), creation, slot: slot.id, type: encoded.type, data: encoded.data, bytes: encoded.bytes, width: encoded.width, height: encoded.height };
    if (!check) {
      onUse(record);
      return;
    }
    // Step 37: the check, before the picture is placed (the sheet stays up while it runs).
    setChecking(true);
    setRefused(false);
    setProblem(null);
    const result = await check({ type: record.type, data: record.data });
    if (!live.current) return;
    setChecking(false);
    if (result.verdict === 'refused') {
      setRefused(true);
      return;
    }
    onUse(result.verdict === 'approved' ? { ...record, key: result.key } : record);
  };

  const canUndo = history.current?.canUndo() ?? false;

  return createPortal(
    <div
      className="sheet photo-sheet"
      data-testid="photo-sheet"
      data-state={picture ? 'framing' : 'choosing'}
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel.current();
      }}
    >
      <section className="sheet__panel photo diecut" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={lineId} aria-busy={busy || checking}>
        <h2 className="sheet__title" id={titleId}>
          {PHOTO_COPY.title}
        </h2>
        <p className="photo__line" id={lineId}>
          {PHOTO_COPY.line(slot.label)}
        </p>

        {picture ? (
          <>
            <canvas
              ref={box}
              className="photo__box"
              width={boxSize.w}
              height={boxSize.h}
              tabIndex={0}
              role="application"
              aria-roledescription="picture frame"
              aria-label={`Your picture for ${slot.label}`}
              aria-describedby={hintId}
              data-testid="photo-box"
              data-mode={mode}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onWheel={onWheel}
              onKeyDown={onBoxKey}
            />
            <p className="photo__hint" id={hintId}>
              {mode === 'move' ? PHOTO_COPY.frame : PHOTO_COPY.eraseHint}
            </p>
            <div className="photo__tools">
              <div className="photo__modes" role="group" aria-label="What a touch does">
                <button type="button" className="mood photo__mode" aria-pressed={mode === 'move'} data-testid="photo-move" onClick={() => setMode('move')}>
                  {PHOTO_COPY.move}
                </button>
                <button type="button" className="mood photo__mode" aria-pressed={mode === 'erase'} data-testid="photo-erase" onClick={() => setMode('erase')}>
                  {PHOTO_COPY.erase}
                </button>
              </div>
              <div className="photo__zoom">
                <label className="photo__label" htmlFor={zoomId}>
                  {PHOTO_COPY.zoom}
                </label>
                <input id={zoomId} className="create__range" type="range" min={1} max={ZOOM_MAX} step={0.05} value={crop.zoom} data-testid="photo-zoom" onChange={(event) => image && setCrop((c) => zoomCrop(image, aspect, c, Number(event.target.value)))} />
              </div>
              <div className="photo__row">
                <button type="button" className="btn btn--ghost photo__small" data-testid="photo-remove-background" onClick={removeBackground}>
                  {PHOTO_COPY.removeBackground}
                </button>
                <button type="button" className="btn btn--ghost photo__small" data-testid="photo-undo" disabled={!canUndo} onClick={undo}>
                  {PHOTO_COPY.undo}
                </button>
                <button type="button" className="btn btn--ghost photo__small" data-testid="photo-another" onClick={() => file.current?.click()}>
                  {PHOTO_COPY.another}
                </button>
              </div>
            </div>
            <div className="photo__consent">
              <p className="photo__lead">{PHOTO_COPY.consentLead}</p>
              <label className="photo__check">
                <input
                  type="checkbox"
                  className="photo__checkbox"
                  checked={consent}
                  required
                  aria-invalid={say && !consent ? true : undefined}
                  aria-describedby={say ? sayId : undefined}
                  data-testid="photo-consent"
                  onChange={(event) => {
                    setConsent(event.target.checked);
                    setSay(null);
                  }}
                />
                <span>{PHOTO_COPY.consent}</span>
              </label>
              <p className="photo__note">{PHOTO_COPY.checked}</p>
            </div>
          </>
        ) : (
          <div className="photo__sources">
            <button ref={first} type="button" className="btn btn--primary photo__source" data-testid="photo-take" aria-disabled={busy ? 'true' : undefined} onClick={() => camera.current?.click()}>
              {PHOTO_COPY.take}
            </button>
            <button type="button" className="btn btn--ghost photo__source" data-testid="photo-pick" aria-disabled={busy ? 'true' : undefined} onClick={() => file.current?.click()}>
              {PHOTO_COPY.pick}
            </button>
            {busy ? <p className="photo__note">{PHOTO_COPY.working}</p> : null}
          </div>
        )}

        {problem ? (
          <p className="create__error" role="alert" data-testid="photo-problem">
            {problem}
          </p>
        ) : null}
        {say ? (
          <p className="create__error" id={sayId} role="alert" data-testid="photo-say">
            {say}
          </p>
        ) : null}
        {/* Step 37: the check's two lines, calm (a status, not an alert): it runs; it said no (never why). */}
        {checking || refused ? (
          <p className="photo__note photo__verdict" role="status" data-testid="photo-check" data-state={checking ? 'checking' : 'refused'}>
            {checking ? PHOTO_COPY.checking : PHOTO_COPY.refused}
          </p>
        ) : null}

        <div className="photo__actions">
          {picture ? (
            <button ref={first} type="button" className="btn btn--primary photo__use" data-testid="photo-use" aria-disabled={gate.ok && !busy && !checking ? undefined : 'true'} onClick={() => void use()}>
              {PHOTO_COPY.place}
            </button>
          ) : null}
          <button type="button" className="btn btn--ghost photo__cancel" data-testid="photo-cancel" onClick={() => cancel.current()}>
            {PHOTO_COPY.cancel}
          </button>
        </div>

        {/* `capture`: the camera on a phone (the browser picks which; a desktop opens the file chooser). */}
        <input ref={camera} className="photo__file" type="file" accept="image/*" capture hidden tabIndex={-1} data-testid="photo-camera" onChange={(event) => void onFile(event)} />
        <input ref={file} className="photo__file" type="file" accept="image/*" hidden tabIndex={-1} data-testid="photo-file" onChange={(event) => void onFile(event)} />
      </section>
    </div>,
    document.body,
  );
}
