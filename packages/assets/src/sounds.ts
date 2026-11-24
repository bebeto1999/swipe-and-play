import { getManifest, rng } from '@sap/templates';
import { isSoundLook, type SoundLookId } from './looks';
import { seedOf } from './images/index';

/**
 * The library's sounds: each sound slot has a gesture (a few notes with pitch glides and a share of
 * noise: a hit is a short rising blip, a crash a falling noise burst, the game-over sting three
 * falling notes), and each sound look renders every gesture in its own style (a waveform, an
 * envelope, a wobble). Synthesized sample by sample into 16 kHz 8-bit mono WAV: tiny files, played
 * through Web Audio by the engine. Deterministic: the noise comes from a seeded source and the maths
 * is plain IEEE arithmetic, so the same arguments give the same bytes on every machine.
 */
export const SOUND_RATE = 16000;

export interface SoundNote {
  /** Start, in seconds from the sound's start. */
  at: number;
  dur: number;
  /** Pitch at the start and (optionally) the end of the note, gliding exponentially. */
  f0: number;
  f1?: number;
  /** 0..1: how much of the note is noise rather than tone. */
  noise?: number;
  gain?: number;
}

/** Gestures by slot id; `template/slot` overrides the shared one where a template means another thing. */
const GESTURES: Readonly<Record<string, SoundNote[]>> = {
  hit: [{ at: 0, dur: 0.09, f0: 880, f1: 1320 }],
  miss: [{ at: 0, dur: 0.22, f0: 220, f1: 110, noise: 0.15 }],
  over: [
    { at: 0, dur: 0.15, f0: 523.25 },
    { at: 0.16, dur: 0.15, f0: 415.3 },
    { at: 0.32, dur: 0.44, f0: 329.63, f1: 246.94 },
  ],
  jump: [{ at: 0, dur: 0.18, f0: 280, f1: 840 }],
  crash: [{ at: 0, dur: 0.34, f0: 160, f1: 45, noise: 0.85 }],
  pickup: [
    { at: 0, dur: 0.07, f0: 1318.5 },
    { at: 0.07, dur: 0.13, f0: 1975.5 },
  ],
  bounce: [{ at: 0, dur: 0.09, f0: 330, f1: 200, gain: 0.8 }],
  score: [
    { at: 0, dur: 0.09, f0: 523.25 },
    { at: 0.09, dur: 0.09, f0: 659.25 },
    { at: 0.18, dur: 0.09, f0: 783.99 },
    { at: 0.27, dur: 0.26, f0: 1046.5 },
  ],
  launch: [{ at: 0, dur: 0.2, f0: 180, f1: 720, noise: 0.45 }],
  // v1.2 step 2, the quiz: a bright two-note chime, a low buzz, a dry tick for the last seconds.
  right: [
    { at: 0, dur: 0.08, f0: 783.99 },
    { at: 0.08, dur: 0.2, f0: 1174.66 },
  ],
  wrong: [{ at: 0, dur: 0.3, f0: 196, f1: 174.61, noise: 0.25 }],
  tick: [{ at: 0, dur: 0.035, f0: 1600, noise: 0.5, gain: 0.6 }],
  // The story: a soft pop on a choice, a rising arpeggio on a good ending.
  choose: [{ at: 0, dur: 0.1, f0: 520, f1: 780, gain: 0.8 }],
  good: [
    { at: 0, dur: 0.1, f0: 523.25 },
    { at: 0.1, dur: 0.1, f0: 659.25 },
    { at: 0.2, dur: 0.1, f0: 783.99 },
    { at: 0.3, dur: 0.1, f0: 1046.5 },
    { at: 0.4, dur: 0.34, f0: 1318.51 },
  ],
  // A flick that scores nothing: a deflating "wah-wah".
  'flick/miss': [
    { at: 0, dur: 0.15, f0: 293.66, f1: 277.18 },
    { at: 0.17, dur: 0.3, f0: 261.63, f1: 196 },
  ],
};

/** Each template sits in its own key, so a runner's jump and a flick's launch never sound alike. */
const TRANSPOSE: Readonly<Record<string, number>> = { 'tap-timing': 0, runner: -2, flick: 3, quiz: 5, story: -4 };

export interface SoundStyle {
  wave: (phase: number) => number;
  attack: number;
  /** Envelope over the note: linear fall or exponential decay. */
  decay: 'linear' | 'exp';
  /** Pitch multiplier at the onset, falling away fast (a bubbly "bloop"). */
  blip: number;
  vibrato: { rate: number; depth: number };
  /** Scales each gesture's noise share. */
  noise: number;
}

const frac = (x: number) => x - Math.floor(x);
/** The four sound looks' styles (v2.0 step 7 reads them for the packs' loops; nothing in the library changes). */
export const SOUND_STYLES: Readonly<Record<SoundLookId, SoundStyle>> = {
  chip: { wave: (ph) => (frac(ph) < 0.5 ? 0.8 : -0.8), attack: 0.002, decay: 'linear', blip: 0, vibrato: { rate: 0, depth: 0 }, noise: 1 },
  soft: { wave: (ph) => Math.sin(2 * Math.PI * ph) + 0.2 * Math.sin(4 * Math.PI * ph), attack: 0.008, decay: 'exp', blip: 0, vibrato: { rate: 5, depth: 0.004 }, noise: 0.4 },
  bubble: { wave: (ph) => Math.sin(2 * Math.PI * ph), attack: 0.004, decay: 'exp', blip: 0.5, vibrato: { rate: 14, depth: 0.04 }, noise: 0.5 },
  buzz: { wave: (ph) => 2 * frac(ph) - 1 + 0.5 * (2 * frac(ph * 1.007) - 1), attack: 0.003, decay: 'linear', blip: 0, vibrato: { rate: 0, depth: 0 }, noise: 1.2 },
};

/** The gesture a template's sound slot plays, or null when the slot is not one of its sounds. */
function gestureOf(template: string, slot: string): SoundNote[] | null {
  const found = getManifest(template)?.assetSlots.find((s) => s.id === slot);
  if (found?.kind !== 'sound') return null;
  return GESTURES[`${template}/${slot}`] ?? GESTURES[slot] ?? null;
}

export const hasSound = (template: string, slot: string, look: string): boolean => isSoundLook(look) && gestureOf(template, slot) !== null;

/** Renders a gesture in a style: samples in -1..1, peak at 0.9, faded in and out so nothing clicks. */
export function renderSound(notes: ReadonlyArray<SoundNote>, style: SoundStyle, semitones: number, random: () => number): Float32Array {
  const end = Math.max(...notes.map((n) => n.at + n.dur)) + 0.02;
  const out = new Float32Array(Math.ceil(end * SOUND_RATE));
  const shift = 2 ** (semitones / 12);
  for (const note of notes) {
    const start = Math.round(note.at * SOUND_RATE);
    const count = Math.round(note.dur * SOUND_RATE);
    const f0 = note.f0 * shift;
    const f1 = (note.f1 ?? note.f0) * shift;
    const noise = Math.min(1, (note.noise ?? 0) * style.noise);
    const gain = note.gain ?? 1;
    let phase = 0;
    for (let i = 0; i < count && start + i < out.length; i += 1) {
      const t = i / SOUND_RATE;
      const k = i / count;
      let f = f0 * (f1 / f0) ** k;
      if (style.blip > 0) f *= 1 + style.blip * Math.exp(-t * 40);
      if (style.vibrato.depth > 0) f *= 1 + style.vibrato.depth * Math.sin(2 * Math.PI * style.vibrato.rate * t);
      phase += f / SOUND_RATE;
      const attack = Math.min(1, t / style.attack);
      const body = style.decay === 'linear' ? 1 - k : Math.exp(-4 * k) * Math.min(1, (1 - k) * 12);
      const tone = style.wave(phase);
      const sample = (1 - noise) * tone + noise * (random() * 2 - 1);
      out[start + i] = (out[start + i] ?? 0) + sample * attack * body * gain;
    }
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const scale = peak > 0 ? 0.9 / peak : 0;
  const fadeIn = Math.round(0.003 * SOUND_RATE);
  const fadeOut = Math.round(0.01 * SOUND_RATE);
  for (let i = 0; i < out.length; i += 1) {
    const edge = Math.min(1, i / fadeIn, (out.length - 1 - i) / fadeOut);
    out[i] = (out[i] ?? 0) * scale * Math.max(0, edge);
  }
  return out;
}

/** PCM 8-bit unsigned mono WAV of the samples (in -1..1) at `rate`. */
export function encodeWav(samples: Float32Array, rate = SOUND_RATE): Uint8Array {
  const n = samples.length;
  const bytes = new Uint8Array(44 + n);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) bytes[offset + i] = s.charCodeAt(i);
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + n, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  ascii(36, 'data');
  view.setUint32(40, n, true);
  for (let i = 0; i < n; i += 1) bytes[44 + i] = Math.round(128 + Math.max(-1, Math.min(1, samples[i] ?? 0)) * 127);
  return bytes;
}

export interface Sound {
  bytes: Uint8Array;
  /** The length in seconds, to the millisecond. */
  seconds: number;
}

/**
 * The sound for one template's sound slot in one look (a WAV file), or null when the slot is not a
 * sound of that template or the look is not a sound look.
 */
export function soundFor(template: string, slot: string, look: string): Sound | null {
  if (!isSoundLook(look)) return null;
  const notes = gestureOf(template, slot);
  if (!notes) return null;
  const samples = renderSound(notes, SOUND_STYLES[look], TRANSPOSE[template] ?? 0, rng(seedOf(`${template}-${slot}-${look}`)));
  return { bytes: encodeWav(samples), seconds: Math.round((samples.length / SOUND_RATE) * 1000) / 1000 };
}
