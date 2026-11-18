import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pixels } from './cutout';
import { PhotoSheet } from './PhotoSheet';
import { PHOTO_COPY } from './photoRules';

// The photo tool in jsdom: no canvas here (getContext answers null), so the file's decoding and the final
// encoding are handed in; everything between (the frame, the cut, Undo, the consent gate) is the real code.

const PNG = `data:image/png;base64,${btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(52).fill(0)))}`;

/** A 40×30 picture: a plain wall with a dark subject in the middle. */
function dogOnAWall(): Pixels {
  const width = 40;
  const height = 30;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const subject = Math.hypot(x - 20, y - 15) < 8;
      data.set(subject ? [90, 60, 30, 255] : [230, 220, 200, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

const slot = { id: 'runner', label: 'Runner', size: { w: 128, h: 128 } };

function sheet(extra: Partial<Parameters<typeof PhotoSheet>[0]> = {}) {
  const onUse = vi.fn();
  const onCancel = vi.fn();
  const decode = vi.fn(async () => dogOnAWall());
  const encode = vi.fn((_picture: Pixels, _alpha: Uint8ClampedArray, _rect: unknown, _out: unknown) => ({ data: PNG, type: 'image/png' as const, bytes: 60, width: 256, height: 256 }));
  const utils = render(<PhotoSheet slot={slot} creation="c-draft00001" onUse={onUse} onCancel={onCancel} decode={decode} encode={encode} newId={() => 'p-testtest01'} {...extra} />);
  return { ...utils, onUse, onCancel, decode, encode };
}

async function pick(input: HTMLElement, file = new File(['not really a jpeg'], 'dog.jpg', { type: 'image/jpeg' })) {
  await act(async () => void fireEvent.change(input, { target: { files: [file] } }));
}

let app: HTMLElement;
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  app = document.createElement('div');
  app.className = 'app';
  document.body.append(app);
});
afterEach(() => {
  app.remove();
  vi.restoreAllMocks();
});

describe('the photo tool (step 36)', () => {
  it('offers the camera (capture) or a picture from the device, both read here only', () => {
    sheet();
    expect(screen.getByRole('dialog', { name: PHOTO_COPY.title })).toBeTruthy();
    expect(screen.getByText(PHOTO_COPY.line('Runner'))).toBeTruthy();
    const camera = screen.getByTestId('photo-camera');
    const file = screen.getByTestId('photo-file');
    expect(camera.getAttribute('accept')).toBe('image/*');
    expect(camera.hasAttribute('capture')).toBe(true);
    expect(file.getAttribute('accept')).toBe('image/*');
    expect(file.hasAttribute('capture')).toBe(false);
    expect(document.activeElement).toBe(screen.getByTestId('photo-take'));
    expect(screen.queryByTestId('photo-use'), 'nothing to place yet').toBeNull();
  });

  it('places nothing until the consent box is ticked, then hands over the framed picture once', async () => {
    const { onUse, encode, decode } = sheet();
    await pick(screen.getByTestId('photo-file'));
    expect(decode).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('photo-sheet').getAttribute('data-state')).toBe('framing');
    expect(screen.getByTestId('photo-box')).toBeTruthy();
    expect(screen.getByText(PHOTO_COPY.consent)).toBeTruthy();
    expect(screen.getByText(PHOTO_COPY.checked)).toBeTruthy();

    const use = screen.getByTestId('photo-use');
    expect(use.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(use);
    expect(screen.getByTestId('photo-say').textContent).toBe(PHOTO_COPY.tickFirst);
    expect(onUse).not.toHaveBeenCalled();
    expect(encode).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('photo-consent'));
    expect(use.getAttribute('aria-disabled')).toBeNull();
    expect(screen.queryByTestId('photo-say')).toBeNull();
    fireEvent.click(use);
    // The framed picture: the slot's aspect (square) covering the 40×30 picture, at the slot's output size.
    expect(encode).toHaveBeenCalledWith(expect.objectContaining({ width: 40, height: 30 }), expect.any(Uint8ClampedArray), { x: 5, y: 0, w: 30, h: 30 }, { w: 256, h: 256 });
    expect(onUse).toHaveBeenCalledWith({ v: 1, id: 'p-testtest01', creation: 'c-draft00001', slot: 'runner', type: 'image/png', data: PNG, bytes: 60, width: 256, height: 256 });
  });

  it('cuts the background on the device and undoes it; the cut is what is encoded', async () => {
    const { encode } = sheet();
    await pick(screen.getByTestId('photo-file'));
    const undo = screen.getByTestId('photo-undo') as HTMLButtonElement;
    expect(undo.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('photo-remove-background'));
    expect(undo.disabled).toBe(false);
    fireEvent.click(screen.getByTestId('photo-consent'));
    fireEvent.click(screen.getByTestId('photo-use'));
    const alpha = encode.mock.calls[0]?.[1] as Uint8ClampedArray;
    expect(alpha[0], 'the wall’s corner is cut').toBe(0);
    expect(alpha[15 * 40 + 20], 'the subject stays').toBe(255);
    fireEvent.click(undo);
    expect(undo.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('photo-use'));
    const restored = encode.mock.calls[1]?.[1] as Uint8ClampedArray;
    expect(restored[0]).toBe(255);
  });

  it('Move and Erase, and the zoom slider', async () => {
    sheet();
    await pick(screen.getByTestId('photo-file'));
    expect(screen.getByTestId('photo-move').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('photo-erase'));
    expect(screen.getByTestId('photo-erase').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('photo-box').getAttribute('data-mode')).toBe('erase');
    expect(screen.getByText(PHOTO_COPY.eraseHint)).toBeTruthy();
    const zoom = screen.getByTestId('photo-zoom') as HTMLInputElement;
    fireEvent.change(zoom, { target: { value: '9' } });
    expect(zoom.value).toBe('4');
  });

  it('says plainly when a file is not a picture or too big (the browser’s own decoder)', async () => {
    const { unmount } = render(<PhotoSheet slot={slot} creation="c-draft00001" onUse={vi.fn()} onCancel={vi.fn()} />);
    await pick(screen.getByTestId('photo-file'), new File(['hello'], 'notes.txt', { type: 'text/plain' }));
    expect(screen.getByTestId('photo-problem').textContent).toBe(PHOTO_COPY.notPicture);
    const huge = new File(['x'], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(huge, 'size', { value: 40 * 1024 * 1024 });
    await pick(screen.getByTestId('photo-file'), huge);
    expect(screen.getByTestId('photo-problem').textContent).toBe(PHOTO_COPY.tooBig);
    unmount();
  });

  it('is modal: the app behind is inert, keys stop at it, Escape and Cancel close it', () => {
    const keys = vi.fn();
    window.addEventListener('keydown', keys);
    const { onCancel, unmount } = sheet();
    expect(app.hasAttribute('inert')).toBe(true);
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(keys).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('photo-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(2);
    unmount();
    expect(app.hasAttribute('inert')).toBe(false);
    window.removeEventListener('keydown', keys);
  });
});

describe('the check before a picture can be shared (step 37)', () => {
  const KEY = `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'a'.repeat(64)}.png`;

  async function framedAndTicked(check: NonNullable<Parameters<typeof PhotoSheet>[0]['check']>) {
    const utils = sheet({ check });
    await pick(screen.getByTestId('photo-file'));
    fireEvent.click(screen.getByTestId('photo-consent'));
    return utils;
  }

  it('approved: checked after the consent box, then placed with its bucket key', async () => {
    const check = vi.fn(async () => ({ verdict: 'approved' as const, key: KEY }));
    const { onUse } = await framedAndTicked(check);
    await act(async () => void fireEvent.click(screen.getByTestId('photo-use')));
    expect(check).toHaveBeenCalledWith({ type: 'image/png', data: PNG });
    expect(onUse).toHaveBeenCalledTimes(1);
    expect(onUse.mock.calls[0]?.[0]).toMatchObject({ id: 'p-testtest01', key: KEY, data: PNG });
  });

  it('nothing is checked before the box is ticked', async () => {
    const check = vi.fn(async () => ({ verdict: 'approved' as const, key: KEY }));
    sheet({ check });
    await pick(screen.getByTestId('photo-file'));
    await act(async () => void fireEvent.click(screen.getByTestId('photo-use')));
    expect(check).not.toHaveBeenCalled();
  });

  it('says it is checking, holds Use this picture meanwhile, and a second tap sends nothing', async () => {
    let answer: (value: { verdict: 'approved'; key: string }) => void = () => undefined;
    const check = vi.fn(() => new Promise<{ verdict: 'approved'; key: string }>((resolve) => (answer = resolve)));
    const { onUse } = await framedAndTicked(check);
    await act(async () => void fireEvent.click(screen.getByTestId('photo-use')));
    expect(screen.getByTestId('photo-check').textContent).toBe(PHOTO_COPY.checking);
    expect(screen.getByTestId('photo-check').getAttribute('role')).toBe('status');
    expect(screen.getByTestId('photo-use').getAttribute('aria-disabled')).toBe('true');
    await act(async () => void fireEvent.click(screen.getByTestId('photo-use')));
    expect(check).toHaveBeenCalledTimes(1);
    await act(async () => answer({ verdict: 'approved', key: KEY }));
    expect(onUse).toHaveBeenCalledTimes(1);
  });

  it('refused: one calm line, never the reason; nothing placed; another picture clears it', async () => {
    const check = vi.fn(async () => ({ verdict: 'refused' as const }));
    const { onUse } = await framedAndTicked(check);
    await act(async () => void fireEvent.click(screen.getByTestId('photo-use')));
    const line = screen.getByTestId('photo-check');
    expect(line.textContent).toBe('This picture can’t be used in shared games. Try another, or use the library art.');
    expect(line.getAttribute('data-state')).toBe('refused');
    expect(line.getAttribute('role')).toBe('status');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onUse).not.toHaveBeenCalled();
    expect(screen.getByTestId('photo-sheet')).toBeTruthy();
    await pick(screen.getByTestId('photo-file'));
    expect(screen.queryByTestId('photo-check')).toBeNull();
  });

  it('unavailable (offline, a failure, the limit): placed on this device only, as before', async () => {
    const check = vi.fn(async () => ({ verdict: 'unavailable' as const, why: 'offline' }));
    const { onUse } = await framedAndTicked(check);
    await act(async () => void fireEvent.click(screen.getByTestId('photo-use')));
    expect(onUse).toHaveBeenCalledTimes(1);
    expect(onUse.mock.calls[0]?.[0]).not.toHaveProperty('key');
  });

  it('a sheet closed while the check runs places nothing', async () => {
    let answer: (value: { verdict: 'approved'; key: string }) => void = () => undefined;
    const check = vi.fn(() => new Promise<{ verdict: 'approved'; key: string }>((resolve) => (answer = resolve)));
    const { onUse, unmount } = await framedAndTicked(check);
    await act(async () => void fireEvent.click(screen.getByTestId('photo-use')));
    unmount();
    await act(async () => answer({ verdict: 'approved', key: KEY }));
    expect(onUse).not.toHaveBeenCalled();
  });
});
