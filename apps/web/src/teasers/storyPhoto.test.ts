import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEASER_PHOTO_RULES, teaserPhotoInfo } from '@sap/shared/teasers';
import { PHOTO_GROUND, PHOTO_QUALITIES, PHOTO_SHRINKS, decodePhoto, encodePhoto, makeStoryPhoto, seenPart, storyPhotoSize, takeStoryPhoto } from './storyPhoto';

// Stories (docs/stories.md 2.3, "The photo the app sends"): the picture made small on the phone. The canvas here is a fake
// that answers a real JPEG header of the size it was given (jsdom has no canvas), so the check the server runs
// (`teaserPhotoProblem`) is the real one.

/** A JPEG's first bytes with a frame header of `w` x `h`, padded to `size` bytes. */
function jpeg(w: number, h: number, size = 400): Uint8Array<ArrayBuffer> {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 0xff, w >> 8, w & 0xff, 0x03];
  const bytes = new Uint8Array(Math.max(size, head.length + 16));
  bytes.set(head);
  return bytes;
}

interface Drawn {
  width: number;
  height: number;
  quality: number;
}

/** A document whose canvas "encodes" a JPEG of its own size; `bytesFor` says how big each try comes out. */
function fakeDoc(bytesFor: (try_: Drawn) => number = () => 400, options: { context?: boolean; blob?: boolean; draw?: () => void } = {}) {
  const tries: Drawn[] = [];
  const fills: string[] = [];
  const draws: Array<{ image: unknown; width: number; height: number; from?: number[] }> = [];
  const doc = {
    createElement: (name: string) => {
      if (name !== 'canvas') return document.createElement(name);
      const canvas = {
        width: 0,
        height: 0,
        getContext: () =>
          options.context === false
            ? null
            : {
                set fillStyle(value: string) {
                  fills.push(value);
                },
                fillRect: () => undefined,
                // The whole picture (5 arguments), or a part of it (9: the part, then where it goes).
                drawImage: (image: unknown, ...at: number[]) => {
                  options.draw?.();
                  if (at.length === 8) draws.push({ image, width: at[6] as number, height: at[7] as number, from: at.slice(0, 4) });
                  else draws.push({ image, width: at[2] as number, height: at[3] as number });
                },
              },
        toBlob: (done: (blob: Blob | null) => void, type: string, quality: number) => {
          const drawn = { width: canvas.width, height: canvas.height, quality };
          tries.push(drawn);
          done(options.blob === false ? null : new Blob([jpeg(canvas.width, canvas.height, bytesFor(drawn))], { type }));
        },
      };
      return canvas;
    },
  } as unknown as Document;
  return { doc, tries, fills, draws };
}

afterEach(() => vi.unstubAllGlobals());

describe('a story’s photo: its size', () => {
  it('keeps a picture that fits, makes a big one 1920 on its longest side, and keeps the aspect', () => {
    expect(storyPhotoSize(1080, 1920)).toEqual({ width: 1080, height: 1920 });
    expect(storyPhotoSize(640, 480)).toEqual({ width: 640, height: 480 });
    expect(storyPhotoSize(4032, 3024)).toEqual({ width: 1920, height: 1440 });
    expect(storyPhotoSize(3024, 4032)).toEqual({ width: 1440, height: 1920 });
    expect(storyPhotoSize(8000, 8000)).toEqual({ width: 1920, height: 1920 });
  });

  it('never goes under 64 on a side: a tiny picture grows, a strip that cannot fit both rules is refused', () => {
    expect(storyPhotoSize(32, 48)).toEqual({ width: 64, height: 96 });
    expect(storyPhotoSize(64, 1920)).toEqual({ width: 64, height: 1920 });
    expect(storyPhotoSize(3000, 150), '150 would become 96: still fine').toEqual({ width: 1920, height: 96 });
    expect(storyPhotoSize(4000, 100), 'a strip narrower than 64:1920').toBeNull();
    expect(storyPhotoSize(10, 400)).toBeNull();
    expect(storyPhotoSize(0, 100)).toBeNull();
    expect(storyPhotoSize(Number.NaN, 100)).toBeNull();
    expect(storyPhotoSize(Number.POSITIVE_INFINITY, 100)).toBeNull();
  });
});

describe('a story’s photo: drawn and encoded', () => {
  it('draws the picture at its story size over the app’s ground and sends a JPEG the server’s check takes', async () => {
    const { doc, tries, fills, draws } = fakeDoc();
    const image = { marker: 'bitmap' } as unknown as CanvasImageSource;
    const answer = await encodePhoto({ image, width: 4032, height: 3024 }, doc);
    expect(answer.ok).toBe(true);
    if (!answer.ok) return;
    expect(answer.photo).toMatchObject({ width: 1920, height: 1440 });
    expect(answer.photo.blob.type).toBe('image/jpeg');
    expect(teaserPhotoInfo(new Uint8Array(await answer.photo.blob.arrayBuffer()))).toEqual({ type: 'image/jpeg', width: 1920, height: 1440 });
    expect(tries).toEqual([{ width: 1920, height: 1440, quality: PHOTO_QUALITIES[0] }]);
    expect(fills).toEqual([PHOTO_GROUND]);
    expect(draws).toEqual([{ image, width: 1920, height: 1440 }]);
  });

  it('lowers the quality, then the size, until the picture is under 1.5 MB', async () => {
    const over = TEASER_PHOTO_RULES.maxBytes + 1;
    // Too big at every quality at full size; fine at the second quality once smaller.
    const { doc, tries } = fakeDoc((drawn) => (drawn.width === 1920 ? over : drawn.quality === PHOTO_QUALITIES[0] ? over : 900_000));
    const answer = await encodePhoto({ image: {} as CanvasImageSource, width: 1920, height: 1080 }, doc);
    expect(answer).toMatchObject({ ok: true, photo: { width: 1536, height: 864 } });
    expect(tries.map((t) => [t.width, t.quality])).toEqual([...PHOTO_QUALITIES.map((q) => [1920, q]), [1536, PHOTO_QUALITIES[0]], [1536, PHOTO_QUALITIES[1]]]);
    if (answer.ok) expect(answer.photo.blob.size).toBeLessThanOrEqual(TEASER_PHOTO_RULES.maxBytes);
  });

  it('gives up calmly: never under the cap, a shape that cannot be sent, a browser without a canvas', async () => {
    const never = fakeDoc(() => TEASER_PHOTO_RULES.maxBytes + 1);
    expect(await encodePhoto({ image: {} as CanvasImageSource, width: 1920, height: 1080 }, never.doc)).toEqual({ ok: false, problem: 'too-big' });
    expect(never.tries).toHaveLength((PHOTO_SHRINKS + 1) * PHOTO_QUALITIES.length);
    expect(await encodePhoto({ image: {} as CanvasImageSource, width: 4000, height: 100 }, fakeDoc().doc)).toEqual({ ok: false, problem: 'shape' });
    expect(await encodePhoto({ image: {} as CanvasImageSource, width: 0, height: 0 }, fakeDoc().doc)).toEqual({ ok: false, problem: 'unreadable' });
    expect(await encodePhoto({ image: {} as CanvasImageSource, width: 800, height: 600 }, fakeDoc(undefined, { context: false }).doc)).toEqual({ ok: false, problem: 'unsupported' });
    expect(await encodePhoto({ image: {} as CanvasImageSource, width: 800, height: 600 }, fakeDoc(undefined, { blob: false }).doc)).toEqual({ ok: false, problem: 'unsupported' });
    const broken = fakeDoc(undefined, {
      draw: () => {
        throw new Error('tainted');
      },
    });
    expect(await encodePhoto({ image: {} as CanvasImageSource, width: 800, height: 600 }, broken.doc)).toEqual({ ok: false, problem: 'unreadable' });
  });

  it('a chosen picture is decoded UPRIGHT (the phone’s turn applied) and its bitmap closed after', async () => {
    const close = vi.fn();
    const decode = vi.fn(async () => ({ width: 3024, height: 4032, close }));
    vi.stubGlobal('createImageBitmap', decode);
    const file = new Blob(['picture'], { type: 'image/heic' });
    const { doc, draws } = fakeDoc();
    const answer = await makeStoryPhoto(file, doc);
    expect(decode).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' });
    expect(answer).toMatchObject({ ok: true, photo: { width: 1440, height: 1920 } });
    expect(draws).toHaveLength(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('a picture no decoder reads is "unreadable", never a throw', async () => {
    vi.stubGlobal('createImageBitmap', async () => Promise.reject(new Error('not a picture')));
    if (!URL.createObjectURL) Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:test', configurable: true });
    if (!URL.revokeObjectURL) Object.defineProperty(URL, 'revokeObjectURL', { value: () => undefined, configurable: true });
    // The <img> fallback: it fails too.
    const img = { decoding: '', naturalWidth: 0, naturalHeight: 0, onload: null as null | (() => void), onerror: null as null | (() => void), set src(_value: string) {
      queueMicrotask(() => this.onerror?.());
    } };
    const doc = { createElement: () => img } as unknown as Document;
    expect(await decodePhoto(new Blob(['x']), doc)).toBeNull();
    expect(await makeStoryPhoto(new Blob(['x']), doc)).toEqual({ ok: false, problem: 'unreadable' });
  });

  it('a camera photo is the live view’s frame, as the lens saw it; none before the camera has a picture', async () => {
    const { doc, draws } = fakeDoc();
    const video = { videoWidth: 1280, videoHeight: 720, ownerDocument: doc } as unknown as HTMLVideoElement;
    const answer = await takeStoryPhoto(video);
    expect(answer).toMatchObject({ ok: true, photo: { width: 1280, height: 720 } });
    expect(draws).toEqual([{ image: video, width: 1280, height: 720 }]);
    expect(await takeStoryPhoto({ videoWidth: 0, videoHeight: 0, ownerDocument: doc } as unknown as HTMLVideoElement)).toEqual({ ok: false, problem: 'unreadable' });
  });

  it('a camera photo is what the player SAW: the view covers its box, so the frame’s edges that were cut there are not in it', async () => {
    // A wide lens (1920x1080) in a tall view (336x660): the middle 550 of its width was on the screen.
    expect(seenPart(1920, 1080, 336, 660)).toEqual({ x: 685, y: 0, width: 550, height: 1080 });
    // A tall lens (1080x1920) in a slightly taller view: a sliver off each side.
    expect(seenPart(1080, 1920, 336, 660)).toEqual({ x: 51, y: 0, width: 977, height: 1920 });
    // A view wider than the lens: the top and the foot are cut.
    expect(seenPart(1080, 1920, 400, 400)).toEqual({ x: 0, y: 420, width: 1080, height: 1080 });
    // The same shape, or a view that is not laid out: the whole frame.
    expect(seenPart(1080, 1920, 270, 480)).toEqual({ x: 0, y: 0, width: 1080, height: 1920 });
    expect(seenPart(1280, 720, 0, 0)).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    const { doc, draws } = fakeDoc();
    const video = { videoWidth: 1920, videoHeight: 1080, clientWidth: 336, clientHeight: 660, ownerDocument: doc } as unknown as HTMLVideoElement;
    const answer = await takeStoryPhoto(video);
    expect(answer).toMatchObject({ ok: true, photo: { width: 550, height: 1080 } });
    expect(draws).toEqual([{ image: video, width: 550, height: 1080, from: [685, 0, 550, 1080] }]);
  });
});
