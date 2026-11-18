import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PHOTO_MAX_BYTES } from '@sap/shared';
import { base64Of, readPicture, sha256Hex } from './image';
import { pngBytes, webpBytes } from './testing';

describe('readPicture (step 37): a PNG or WebP by its own bytes, sized', () => {
  it('reads a real PNG (the e2e fixture, 480 x 360)', () => {
    const bytes = new Uint8Array(readFileSync(join(__dirname, '..', '..', '..', 'tests', 'e2e', 'fixtures', 'photo.png')));
    expect(readPicture(bytes)).toEqual({ type: 'image/png', width: 480, height: 360 });
  });

  it('reads the three WebP forms and a PNG’s size', () => {
    expect(readPicture(pngBytes(640, 320))).toEqual({ type: 'image/png', width: 640, height: 320 });
    expect(readPicture(webpBytes(1280, 720, 'VP8 '))).toEqual({ type: 'image/webp', width: 1280, height: 720 });
    expect(readPicture(webpBytes(300, 1000, 'VP8L'))).toEqual({ type: 'image/webp', width: 300, height: 1000 });
    expect(readPicture(webpBytes(1024, 8, 'VP8X'))).toEqual({ type: 'image/webp', width: 1024, height: 8 });
  });

  it('refuses the rest: empty, too big, another format, a broken header or length, a side out of 8..1280', () => {
    expect(readPicture(new Uint8Array())).toEqual({ problem: 'empty' });
    expect(readPicture(pngBytes(64, 64, PHOTO_MAX_BYTES))).toEqual({ problem: 'too-big' });
    expect(readPicture(new TextEncoder().encode('GIF89a and some more bytes to read'))).toEqual({ problem: 'not-a-picture' });
    const truncated = pngBytes(64, 64).subarray(0, 60);
    expect(readPicture(truncated)).toEqual({ problem: 'not-a-picture' });
    const webp = webpBytes(64, 64);
    expect(readPicture(webp.subarray(0, webp.length - 1))).toEqual({ problem: 'not-a-picture' });
    const unknownChunk = webpBytes(64, 64);
    unknownChunk.set([0x41, 0x4c, 0x50, 0x48], 12);
    expect(readPicture(unknownChunk)).toEqual({ problem: 'not-a-picture' });
    expect(readPicture(pngBytes(7, 64))).toEqual({ problem: 'size' });
    expect(readPicture(webpBytes(1281, 64, 'VP8X'))).toEqual({ problem: 'size' });
    expect(readPicture(pngBytes(0x7fffffff, 64))).toEqual({ problem: 'size' });
  });

  it('hashes and encodes the bytes', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    const bytes = new Uint8Array(100_000).map((_, i) => i % 251);
    expect(base64Of(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });
});
