import { LIBRARY_BUDGET_BYTES, MANIFESTS, RULE_EFFECT_VALUES } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { IMAGE_LOOK_IDS, SOUND_LOOK_IDS } from './looks';
import { SOUND_RATE, encodeWav, hasSound, soundFor } from './sounds';

const soundSlots = MANIFESTS.flatMap((m) => m.assetSlots.filter((s) => s.kind === 'sound').map((s) => ({ template: m.id, slot: s.id })));
const ascii = (bytes: Uint8Array, from: number, to: number) => Buffer.from(bytes.subarray(from, to)).toString('ascii');

describe('the library sounds (step 19)', () => {
  it('synthesizes every sound slot of every template in every sound look as a small 16 kHz 8-bit mono WAV', () => {
    expect(soundSlots.map((s) => `${s.template}/${s.slot}`)).toEqual(
      expect.arrayContaining(['tap-timing/hit', 'tap-timing/miss', 'tap-timing/over', 'runner/jump', 'runner/crash', 'runner/pickup', 'runner/over', 'flick/bounce', 'flick/score', 'flick/launch', 'flick/miss', 'flick/over']),
    );
    for (const { template, slot } of soundSlots) {
      for (const look of SOUND_LOOK_IDS) {
        const name = `${template}/${slot}/${look}`;
        const sound = soundFor(template, slot, look);
        expect(sound, name).not.toBeNull();
        expect(hasSound(template, slot, look)).toBe(true);
        const { bytes, seconds } = sound!;
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        expect(ascii(bytes, 0, 4) + ascii(bytes, 8, 16) + ascii(bytes, 36, 40), name).toBe('RIFFWAVEfmt data');
        expect([view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint16(34, true)], name).toEqual([1, 1, SOUND_RATE, 8]);
        expect(view.getUint32(40, true), name).toBe(bytes.length - 44);
        expect(seconds, name).toBeCloseTo((bytes.length - 44) / SOUND_RATE, 2);
        expect(seconds, `${name} is short`).toBeLessThan(1);
        expect(bytes.length, name).toBeLessThanOrEqual(LIBRARY_BUDGET_BYTES.sound);
        const samples = bytes.subarray(44);
        expect(Math.max(...samples) - Math.min(...samples), `${name} is audible`).toBeGreaterThan(150);
        // Faded in and out: no click at either end.
        expect(Math.abs(samples[0]! - 128), name).toBeLessThanOrEqual(1);
        expect(Math.abs(samples[samples.length - 1]! - 128), name).toBeLessThanOrEqual(1);
      }
    }
  });

  it('is deterministic: the same bytes twice; every look and every slot sounds different', () => {
    const all = new Set<string>();
    for (const { template, slot } of soundSlots) {
      for (const look of SOUND_LOOK_IDS) {
        const a = soundFor(template, slot, look)!.bytes;
        const b = soundFor(template, slot, look)!.bytes;
        expect(Buffer.from(a).equals(Buffer.from(b)), `${template}/${slot}/${look}`).toBe(true);
        all.add(Buffer.from(a).toString('base64'));
      }
    }
    expect(all.size).toBe(soundSlots.length * SOUND_LOOK_IDS.length);
  });

  it('makes nothing for a picture slot, an image look or an unknown slot', () => {
    expect(soundFor('tap-timing', 'hero', 'chip')).toBeNull();
    expect(soundFor('tap-timing', 'hit', IMAGE_LOOK_IDS[0])).toBeNull();
    expect(soundFor('runner', 'fanfare', 'chip')).toBeNull();
    expect(hasSound('flick', 'puck', 'soft')).toBe(false);
  });

  it('encodes samples in -1..1 as unsigned 8-bit around 128, clipping outside', () => {
    const bytes = encodeWav(new Float32Array([0, 1, -1, 2, -2, 0.5]));
    expect([...bytes.subarray(44)]).toEqual([128, 255, 1, 255, 1, 192]);
    expect(bytes.length).toBe(50);
  });
});

describe('v1.2 step 4: the rule cards’ sound styles', () => {
  it('are the library’s sound looks, every one (a card may switch a game to any of them)', () => {
    expect([...RULE_EFFECT_VALUES.sounds]).toEqual([...SOUND_LOOK_IDS]);
  });
});
