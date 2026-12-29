/**
 * One of our songs (library/songs.ts), decoded and looped without a gap. The engine's music and the studio's song list
 * both play through here, so a creator hears the loop the game plays. No engine code is imported: the scripts that cut
 * the songs use findMark too.
 */
import type { Song } from '../library/songs';

/** A song ready to play: `from` and `to` are the loop's places in this buffer. */
export interface LoadedSong { buffer: AudioBuffer; from: number; to: number }

/** Quieter than this is silence; the mark is louder. */
const SILENCE = 0.1;
/** A mark further off than this is no decoder's doing: the file has another one, or none. */
const FARTHEST = 0.1;

/**
 * The second at which the mark at the start of a song file sounds, or null: the first sample that reaches half of the
 * mark's loudest. Half, because an MP3 blurs a sharp sound and puts a faint copy of it before it.
 */
export function findMark(samples: Float32Array, rate: number): number | null {
  const first = samples.findIndex((v) => Math.abs(v) >= SILENCE);
  if (first < 0) return null;
  const near = samples.subarray(first, first + Math.ceil(rate * 0.01));
  const half = near.reduce((top, v) => Math.max(top, Math.abs(v)), 0) / 2;
  return (first + near.findIndex((v) => Math.abs(v) >= half)) / rate;
}

/** Both ways of asking: older iPhones know only the callbacks, and there the promise of newer ones would stay unanswered. */
function decode(ctx: BaseAudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((ok, no) => {
    // A copy: decoding takes the bytes away from the caller, who may need them again.
    const asked = ctx.decodeAudioData(bytes.slice(0), ok, no) as Promise<AudioBuffer> | undefined;
    asked?.catch(no);
  });
}

/**
 * Decodes a song's file. Decoders do not agree where an MP3 begins (an iPhone may start it 26 ms later), so the mark
 * says how far off this one is and the loop moves with it. Rejects when the bytes are no sound (a page instead of the
 * file, say) or end before the loop does: the caller stays silent or says so.
 */
export async function decodeSong(ctx: BaseAudioContext, bytes: ArrayBuffer, song: Pick<Song, 'from' | 'to' | 'mark'>): Promise<LoadedSong> {
  const buffer = await decode(ctx, bytes).catch(() => null);
  if (!buffer) throw new Error('The song file cannot be read');
  const head = buffer.getChannelData(0).subarray(0, Math.ceil(song.from * buffer.sampleRate));
  const mark = findMark(head, buffer.sampleRate);
  const late = mark === null || Math.abs(mark - song.mark) > FARTHEST ? 0 : mark - song.mark;
  const loaded = { buffer, from: song.from + late, to: song.to + late };
  if (loaded.to > buffer.duration) throw new Error('The song file is cut short');
  return loaded;
}

export interface LoopOptions {
  /** Where in the loop to begin, in seconds after `from`; more than one round is fine. */
  at?: number;
  /** 0..1. */
  volume?: number;
  /** Seconds. */
  fadeIn?: number;
}

export interface PlayingLoop {
  /** When it began on the clock of the audio context: `at` was heard then (less the way to the loudspeaker). */
  startedAt: number;
  /** Fades out over so many seconds and ends by itself, on the audio clock: no frame has to come for it. */
  stop(fadeSeconds?: number): void;
  setVolume(volume: number): void;
}

/** The shortest fade: less is heard as a click. */
const CLICK = 0.02;

/** Plays a song round and round into `out` until it is stopped. The context may still sleep: it begins when it wakes. */
export function playLoop(ctx: BaseAudioContext, out: AudioNode, song: LoadedSong, { at = 0, volume = 1, fadeIn = 0 }: LoopOptions = {}): PlayingLoop {
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  src.buffer = song.buffer;
  src.loop = true;
  src.loopStart = song.from;
  src.loopEnd = song.to;
  src.connect(gain).connect(out);
  src.onended = () => gain.disconnect();

  // The level is worked out here: Firefox does not say how far a ramp has come.
  let ramp = { from: 0, to: 0, start: 0, end: 0 };
  const glide = (to: number, seconds: number) => {
    const now = ctx.currentTime;
    const done = ramp.end > ramp.start ? Math.min(1, (now - ramp.start) / (ramp.end - ramp.start)) : 1;
    ramp = { from: ramp.from + (ramp.to - ramp.from) * done, to, start: now, end: now + Math.max(CLICK, seconds) };
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(ramp.from, now);
    gain.gain.linearRampToValueAtTime(to, ramp.end);
  };

  const startedAt = ctx.currentTime;
  const length = song.to - song.from;
  glide(volume, fadeIn);
  src.start(startedAt, song.from + (((at % length) + length) % length));
  let stopped = false;
  return {
    startedAt,
    stop(fadeSeconds = 0) {
      stopped = true;
      glide(0, fadeSeconds);
      try { src.stop(ramp.end); } catch { /* it has ended already */ }
    },
    setVolume(v) { if (!stopped) glide(v, 0.05); },
  };
}
