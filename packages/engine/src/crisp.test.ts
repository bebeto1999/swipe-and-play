import { describe, expect, it, vi } from 'vitest';
import { crispImage } from './crisp';

/** A loaded picture of this natural size. */
const picture = (width: number, height: number) => ({ naturalWidth: width, naturalHeight: height, width, height }) as unknown as HTMLImageElement;

/** A document whose canvases record what is drawn on them. */
function recordingDoc() {
  const canvases: Array<{ width: number; height: number; g: { imageSmoothingEnabled: boolean; drawImage: ReturnType<typeof vi.fn> } }> = [];
  const doc = {
    createElement: () => {
      const g = { imageSmoothingEnabled: true, drawImage: vi.fn() };
      const canvas = { width: 0, height: 0, g, getContext: () => g };
      canvases.push(canvas);
      return canvas;
    },
  } as unknown as Pick<Document, 'createElement'>;
  return { doc, canvases };
}

describe('crispImage (v1.2 step 6: drawings stay crisp at play time)', () => {
  it('scales a 32 px drawing up 16 times, nearest neighbour (smoothing off), once', () => {
    const { doc, canvases } = recordingDoc();
    const img = picture(32, 32);
    const out = crispImage(img, 'data:image/png;base64,AAAA', doc);
    expect(canvases).toHaveLength(1);
    const canvas = canvases[0]!;
    expect(out).toBe(canvas as unknown as HTMLImageElement);
    expect([out.width, out.height]).toEqual([512, 512]);
    expect(canvas.g.imageSmoothingEnabled).toBe(false);
    expect(canvas.g.drawImage).toHaveBeenCalledWith(img, 0, 0, 512, 512);
  });

  it('scales a 64 px drawing from the media bucket 8 times', () => {
    const { doc } = recordingDoc();
    const out = crispImage(picture(64, 64), 'https://media.example/photos/u/abc.png', doc);
    expect([out.width, out.height]).toEqual([512, 512]);
  });

  it('leaves library SVGs, photos and anything larger exactly as they were', () => {
    const { doc, canvases } = recordingDoc();
    for (const [img, url] of [
      [picture(48, 48), '/library/runner/coin/neon.svg'],
      [picture(48, 48), 'https://media.example/library/runner/coin/neon.1a2b3c4d.svg'],
      [picture(48, 48), 'data:image/svg+xml;base64,AAAA'],
      [picture(512, 512), 'data:image/webp;base64,AAAA'],
      [picture(65, 30), 'https://media.example/photos/u/abc.png'],
    ] as const) {
      expect(crispImage(img, url, doc)).toBe(img);
    }
    expect(canvases).toHaveLength(0);
    // Without a document (a worker, a test): unchanged.
    const img = picture(32, 32);
    expect(crispImage(img, 'x.png', null)).toBe(img);
  });
});
