import { IMAGE_LOOK_IDS } from '@sap/assets';
import { PACK_SOUNDS, SOUND_MAX_BYTES } from '@sap/deck/art';
import { describe, expect, it } from 'vitest';
import { LOOP_SECONDS, loopNotes, packSounds } from './sounds';

// A pack's sounds (v2.0 step 7): the six slots and a loop per look, tiny WAVs under the art spec's caps.

describe('packSounds', () => {
  it('gives every look six sounds and one loop of about four seconds, each under its cap, the same bytes twice', () => {
    for (const look of IMAGE_LOOK_IDS) {
      const sounds = packSounds(look);
      expect(sounds.map((s) => s.id)).toEqual([...PACK_SOUNDS, 'loop']);
      for (const s of sounds) {
        expect(s.bytes.length, `${look} ${s.id}`).toBeLessThanOrEqual(SOUND_MAX_BYTES[s.kind]);
        expect(s.file).toBe(`${s.id}.wav`);
        expect(String.fromCharCode(...s.bytes.subarray(0, 4))).toBe('RIFF');
      }
      const loop = sounds[sounds.length - 1]!;
      expect(loop.kind).toBe('loop');
      expect(loop.seconds).toBe(LOOP_SECONDS);
      expect(loop.bytes.length).toBe(44 + LOOP_SECONDS * 16000);
      expect(Buffer.from(packSounds(look)[6]!.bytes).equals(Buffer.from(loop.bytes))).toBe(true);
    }
  });

  it('no two looks hum the same loop', () => {
    const loops = IMAGE_LOOK_IDS.map((look) => Buffer.from(packSounds(look)[6]!.bytes).toString('base64'));
    expect(new Set(loops).size).toBe(IMAGE_LOOK_IDS.length);
    expect(loopNotes('neon').length).toBeGreaterThan(8);
    expect(loopNotes('neon')).toEqual(loopNotes('neon'));
  });
});
