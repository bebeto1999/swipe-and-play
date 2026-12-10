import { describe, expect, it } from 'vitest';
import { PICTURE_HOST, drawMilestone, pictureFileName, type PictureContext } from './milestonePicture';

// Part 4b: the milestone picture, drawn on a 1080 by 1920 canvas (jsdom has none: a recorder stands in for the context).

function recorder() {
  const texts: string[] = [];
  const images: unknown[] = [];
  const gradient = { addColorStop: () => undefined };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    fillRect: () => undefined,
    fillText: (text: string) => void texts.push(text),
    measureText: (text: string) => ({ width: text.length * 30 }),
    beginPath: () => undefined,
    arc: () => undefined,
    roundRect: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    clip: () => undefined,
    drawImage: (image: unknown) => void images.push(image),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    translate: () => undefined,
    scale: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
  };
  return { ctx: ctx as unknown as PictureContext, texts, images };
}

describe('the milestone picture (part 4b)', () => {
  it('a game’s plays: the app’s name, the number, the word, the title, @handle and the address; the game’s picture and the photo drawn', () => {
    const { ctx, texts, images } = recorder();
    const picture = { width: 400, height: 500 } as unknown as CanvasImageSource;
    const photo = { width: 200, height: 200 } as unknown as CanvasImageSource;
    drawMilestone(ctx, { milestone: { kind: 'plays', step: 1000, game: 'hoop', title: 'Hoop Hero', at: 0 }, handle: 'mia_plays', avatar: 'star-pink', verified: true }, { picture, photo });
    expect(texts).toEqual(['Swipe And Play', '1,000', 'plays', 'Hoop Hero', '@mia_plays', PICTURE_HOST]);
    expect(images).toEqual([picture, photo]);
  });

  it('followers: the face takes the picture’s place; without a game picture the title tile writes the title', () => {
    const { ctx, texts, images } = recorder();
    drawMilestone(ctx, { milestone: { kind: 'followers', step: 100, game: null, title: null, at: 0 }, handle: 'mia_plays', avatar: 'star-pink', verified: false }, {});
    expect(texts).toEqual(['Swipe And Play', '100', 'followers', '@mia_plays', PICTURE_HOST]);
    expect(images).toEqual([]);
    const tile = recorder();
    drawMilestone(tile.ctx, { milestone: { kind: 'plays', step: 100, game: 'hoop', title: 'Hoop Hero', at: 0 }, handle: 'mia_plays', verified: false }, {});
    expect(tile.texts.filter((text) => text === 'Hoop Hero')).toHaveLength(2);
  });

  it('names the file by its step and kind', () => {
    expect(pictureFileName({ kind: 'followers', step: 10000 })).toBe('swipe-and-play-10000-followers.png');
  });
});
