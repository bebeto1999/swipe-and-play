/**
 * "Record my play" and the music library (part 5a): the recorder's choices and caps match the contract, and the
 * committed music files are the ones `PREVIEW_MUSIC` lists.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PREVIEW_LIMITS, PREVIEW_MEDIA_RULES, PREVIEW_MUSIC } from '@sap/shared/preview';
import { ownPicture, pickRecordType, RECORD_MAX_BYTES, RECORD_MAX_MS, RECORD_MAX_WIDTH, recordSize } from '@sap/mminer/play/record-play';
import { FACE_MAX_MS, FACE_TYPES, pickType, VOICE_TYPES } from '@/studio/preview/capture';
import { recordProblemWords } from '@/studio/preview/record-words';

const MUSIC_DIR = fileURLToPath(new URL('../public/preview-music/', import.meta.url));

describe('recording the play test', () => {
  it('stays inside the contract\'s caps for a take', () => {
    expect(RECORD_MAX_MS).toBe(PREVIEW_LIMITS.takeMaxMs);
    expect(RECORD_MAX_BYTES).toBe(PREVIEW_MEDIA_RULES.game.maxBytes);
    expect(FACE_MAX_MS).toBe(PREVIEW_LIMITS.faceClipMaxMs);
  });

  it('takes WebM VP9 or VP8 where it can, MP4 on Safari, and sound only when there is a track for it', () => {
    const chrome = (t: string) => t.startsWith('video/webm');
    const safari = (t: string) => t.startsWith('video/mp4');
    expect(pickRecordType(chrome, true)).toBe('video/webm;codecs=vp9,opus');
    expect(pickRecordType(chrome, false)).toBe('video/webm;codecs=vp9');
    expect(pickRecordType((t) => t.includes('vp8') || t === 'video/webm', true)).toBe('video/webm;codecs=vp8,opus');
    expect(pickRecordType(safari, true)).toBe('video/mp4;codecs=avc1.42E01E,mp4a.40.2');
    expect(pickRecordType(safari, false)).toBe('video/mp4;codecs=avc1.42E01E');
    expect(pickRecordType(() => false, true)).toBeNull();
    expect(pickRecordType(() => { throw new Error('x'); }, true)).toBeNull();
    for (const t of [...FACE_TYPES]) expect(PREVIEW_MEDIA_RULES.face.types).toContain(t.split(';')[0]);
    for (const t of [...VOICE_TYPES]) expect(PREVIEW_MEDIA_RULES.voice.types).toContain(t.split(';')[0]);
    expect(pickType((t) => t === 'audio/mp4', VOICE_TYPES)).toBe('audio/mp4');
  });

  it('records portrait at the frame\'s shape, at most 720 wide (480 before 2026-12-15), at the screen\'s own pixels, even sides', () => {
    expect(recordSize(375, 812)).toEqual({ width: 376, height: 812 });
    expect(recordSize(390, 844)).toEqual({ width: 390, height: 844 });
    expect(recordSize(1080, 2340)).toEqual({ width: 720, height: 1560 });
    expect(recordSize(0, 0)).toEqual({ width: 390, height: 844 });
    // A phone 390 CSS px wide at 3 device pixels each: 720 wide, no longer 390.
    expect(recordSize(390, 844, RECORD_MAX_WIDTH, 3)).toEqual({ width: 720, height: 1558 });
    expect(recordSize(390, 844, RECORD_MAX_WIDTH, 1.5)).toEqual({ width: 586, height: 1266 });
    // The run-clip keeper's light picture stays 360 wide on any screen.
    expect(recordSize(390, 844, 360, 3)).toEqual({ width: 360, height: 780 });
    expect(RECORD_MAX_WIDTH).toBe(720);
  });

  it('draws only pictures that keep the canvas origin-clean', () => {
    expect(ownPicture({ currentSrc: 'data:image/png;base64,AA', src: '', crossOrigin: null })).toBe(true);
    expect(ownPicture({ currentSrc: '', src: 'blob:https://x/1', crossOrigin: null })).toBe(true);
    expect(ownPicture({ currentSrc: 'https://media.example/a.webp', src: '', crossOrigin: 'anonymous' })).toBe(true);
    expect(ownPicture({ currentSrc: 'https://media.example/a.webp', src: '', crossOrigin: null })).toBe(false);
  });

  it('says every problem in plain words', () => {
    for (const p of ['unsupported', 'no-game', 'tainted', 'failed'] as const) expect(recordProblemWords(p)).toMatch(/^[A-Z].*\.$/);
  });
});

describe('the music library on disk', () => {
  it('is exactly the six listed files, each with its bytes and hash, and the notice that they are ours', () => {
    const files = readdirSync(MUSIC_DIR).filter((f) => f.endsWith('.mp3')).sort();
    expect(files).toEqual(PREVIEW_MUSIC.map((t) => t.file).sort());
    for (const t of PREVIEW_MUSIC) {
      const bytes = readFileSync(`${MUSIC_DIR}${t.file}`);
      expect(bytes.length, t.id).toBe(t.bytes);
      expect(createHash('sha256').update(bytes).digest('hex'), t.id).toBe(t.sha256);
      // An MP3 frame (no ID3 tag: the script writes none).
      expect(bytes[0]).toBe(0xff);
      expect((bytes[1]! & 0xe0)).toBe(0xe0);
    }
    expect(existsSync(`${MUSIC_DIR}NOTICE.txt`)).toBe(true);
    expect(readFileSync(`${MUSIC_DIR}NOTICE.txt`, 'utf8')).toMatch(/made by Swipe And Play/);
  });
});
