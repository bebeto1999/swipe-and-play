import { IMAGE_LOOKS, SOUND_RATE, SOUND_STYLES, encodeWav, renderSound, seedOf, soundFor, type ImageLookId, type SoundLookId, type SoundNote } from '@sap/assets';
import { rng } from '@sap/deck';
import { PACK_LOOP, PACK_SOUNDS, type PackSound } from '@sap/deck/art';

/**
 * A pack's sounds (v2.0 step 7): the six slots the runtime plays most (`jump`, `pickup`, `hurt`, `pop`, `win`, `lose`)
 * from the library's own synthesized gestures in the look's sound style, and one music loop: a seeded pentatonic
 * phrase of four seconds in the same style, loopable (`renderSound` fades its ends over milliseconds). All 16 kHz
 * 8-bit WAV like the library (tiny, decoded by Web Audio). Each image look has a sound look: the pack sounds like
 * it looks.
 */
export const SOUND_LOOK_OF: Readonly<Record<ImageLookId, SoundLookId>> = {
  neon: 'chip',
  desert: 'soft',
  'night-city': 'buzz',
  beach: 'bubble',
  ice: 'soft',
  candy: 'bubble',
  ember: 'buzz',
  jungle: 'chip',
};

/** The library gesture behind each pack sound. */
const GESTURE_OF: Readonly<Record<PackSound, [template: string, slot: string]>> = {
  jump: ['runner', 'jump'],
  pickup: ['runner', 'pickup'],
  hurt: ['runner', 'crash'],
  pop: ['story', 'choose'],
  win: ['flick', 'score'],
  lose: ['runner', 'over'],
};

/** Each look's key for the loop, so no two packs hum the same tune. */
const LOOP_SEMITONES: Readonly<Record<ImageLookId, number>> = { neon: 0, desert: -5, 'night-city': -7, beach: 2, ice: 5, candy: 4, ember: -3, jungle: -2 };
const PENTATONIC = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
export const LOOP_SECONDS = 4;

export interface PackSoundFile {
  id: string;
  kind: 'sound' | 'loop';
  file: string;
  bytes: Uint8Array;
  seconds: number;
}

/** The loop's notes: sixteen eighths over two bars at 120, a bass note on each bar, a rest now and then (seeded by the pack's id). */
export function loopNotes(look: string): SoundNote[] {
  const r = rng(seedOf(`${look}-loop`));
  const step = LOOP_SECONDS / 16;
  const notes: SoundNote[] = [];
  let degree = Math.floor(r() * 4);
  for (let i = 0; i < 16; i += 1) {
    if (i % 8 === 0) notes.push({ at: i * step, dur: step * 1.8, f0: (PENTATONIC[0] ?? 261.63) / 2, gain: 0.7 });
    if (i % 8 !== 0 && r() < 0.18) continue;
    degree = Math.max(0, Math.min(PENTATONIC.length - 1, degree + (r() < 0.5 ? -1 : 1) * (r() < 0.3 ? 2 : 1)));
    notes.push({ at: i * step, dur: step * 0.85, f0: PENTATONIC[degree] ?? 392, gain: i % 4 === 0 ? 1 : 0.75 });
  }
  return notes;
}

export function packSounds(look: ImageLookId): PackSoundFile[] {
  return synthSounds(look, SOUND_LOOK_OF[look], LOOP_SEMITONES[look]);
}

/**
 * The six sounds and the loop of any pack (v2.0 step 8: a generated pack names its sound look and key in its recipe):
 * the library's gestures in `soundLook`, the loop seeded by the pack's id `name` in `semitones` from C.
 */
export function synthSounds(name: string, soundLook: SoundLookId, semitones: number): PackSoundFile[] {
  const out: PackSoundFile[] = PACK_SOUNDS.map((id) => {
    const [template, slot] = GESTURE_OF[id];
    const sound = soundFor(template, slot, soundLook);
    if (!sound) throw new Error(`no ${template}/${slot} sound in the ${soundLook} look`);
    return { id, kind: 'sound', file: `${id}.wav`, bytes: sound.bytes, seconds: sound.seconds };
  });
  const rendered = renderSound(loopNotes(name), SOUND_STYLES[soundLook], semitones, rng(seedOf(`${name}-loop-noise`)));
  // Exactly the loop's length (a rest at the end is silence, not a shorter bar), so it loops in time.
  const samples = new Float32Array(LOOP_SECONDS * SOUND_RATE);
  samples.set(rendered.subarray(0, samples.length));
  out.push({ id: PACK_LOOP, kind: 'loop', file: `${PACK_LOOP}.wav`, bytes: encodeWav(samples), seconds: LOOP_SECONDS });
  return out;
}

/** The sound look's label for a manifest's `source`. */
export const soundSource = (look: ImageLookId): string => `synthesized by @sap/assets in the ${SOUND_LOOK_OF[look]} sound look for the ${IMAGE_LOOKS[look].label} pack`;
