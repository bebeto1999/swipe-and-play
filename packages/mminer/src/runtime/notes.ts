/**
 * Pitched synth notes, so a game can play a tune or a bass line (the synth presets have fixed
 * pitches). Script API: game.note(pitch, seconds = 0.2, { wave, volume, delay, slide }).
 *
 *   pitch   "C4", "F#3", "Bb5" (note name + octave, A4 = 440 Hz), a MIDI number (60 = C4) or Hz (> 127)
 *   wave    "sine" | "square" | "triangle" | "sawtooth" (default "triangle")
 *   delay   seconds from now (schedules ahead on the audio clock, so a bar of notes keeps exact time)
 *   slide   a pitch to glide to over the note
 */

export type NoteWave = 'sine' | 'square' | 'triangle' | 'sawtooth';
export interface NoteOptions { wave?: NoteWave; volume?: number; delay?: number; slide?: string | number }

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Frequency in Hz of a pitch: a note name ("C4", "F#3", "Bb5"), a MIDI number (0..127) or Hz (above 127). Null when it cannot be read. */
export function noteFreq(pitch: string | number): number | null {
  if (typeof pitch === 'number') {
    if (!Number.isFinite(pitch) || pitch <= 0) return null;
    return pitch > 127 ? pitch : 440 * Math.pow(2, (pitch - 69) / 12);
  }
  const m = /^\s*([A-Ga-g])([#b♯♭]?)(-?\d)\s*$/.exec(String(pitch));
  if (!m) { const n = Number(pitch); return Number.isFinite(n) && String(pitch).trim() !== '' ? noteFreq(n) : null; }
  const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  const midi = 12 * (Number(m[3]) + 1) + STEPS[m[1].toUpperCase()] + acc;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Plays one note on an audio context into `out` (an envelope with a quick attack and a soft release). */
export function playNote(ctx: AudioContext, out: AudioNode, freq: number, seconds: number, o: NoteOptions = {}): void {
  const t = ctx.currentTime + Math.max(0, o.delay ?? 0);
  const dur = Math.max(0.03, Math.min(8, seconds));
  const vol = Math.max(0.0002, Math.min(1, o.volume ?? 0.35));
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = o.wave ?? 'triangle';
  osc.frequency.setValueAtTime(freq, t);
  const to = o.slide !== undefined ? noteFreq(o.slide) : null;
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.setValueAtTime(vol, t + Math.max(0.013, dur * 0.6));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}
