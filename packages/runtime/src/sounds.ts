import { SOUND_SLOTS, type SoundSlot } from './stickers';

/**
 * The sound slot per input and per effect (v2.0 step 4): the simulation names a slot (`sound` events) and the
 * player plays it here. Each slot is a short synthesised blip (one oscillator, a few tens of milliseconds) so a
 * tap, a pickup and a hit are heard apart. Step 7: a pack's sound BANK fills the slots it names (`jump`,
 * `pickup`, `hurt`, `pop`, `win`, `lose`: fetched and decoded once the context exists, played from their buffers;
 * a slot the pack lacks keeps its blip) and its music loop hums under play (`music(true)` on a play start, off at
 * the end and while muted; the context's suspend pauses it with everything else). Heard only in play mode after
 * the first gesture, never in a preview; muted by the host's `sap:sound`. Injectable for tests (`play` records).
 * Nothing here touches the simulation.
 */
export interface SoundBank {
  /** The URL of the pack's folder, ending in a slash. */
  base: string;
  sounds: ReadonlyArray<{ id: string; kind: 'sound' | 'loop'; file: string }>;
}

export interface SoundsOptions {
  muted?: boolean;
  /** A context maker, injectable; absent: the window's AudioContext, or none (silent). */
  createContext?: () => AudioContextLike | null;
  /** Sees every request (slot, heard or not): the player page's debug log. */
  onPlay?: (slot: string, played: boolean) => void;
  /** Step 7: the pack's sounds and loop. */
  bank?: SoundBank | null;
  /** Fetches a sound file's bytes (the window's fetch by default); null when it cannot. */
  fetchBytes?: (url: string) => Promise<ArrayBuffer | null>;
  /**
   * v2.0 step 10: seconds into the current card (the simulation's clock): a loop that starts late (still decoding at the
   * play start) starts at that point of itself, so the music stays in step with a level laid on its beat.
   */
  musicClock?: () => number;
}

export interface AudioContextLike {
  state: string;
  currentTime: number;
  destination: AudioNode;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
  /** Step 7, for a bank: absent on a context that cannot (the synth blips stay). */
  decodeAudioData?(data: ArrayBuffer): Promise<AudioBuffer>;
  createBufferSource?(): AudioBufferSourceNode;
}

/** Each slot's pitch (Hz), length (s) and wave: a vocabulary of blips, not music. */
const VOICES: Readonly<Record<SoundSlot, { hz: number; to: number; s: number; type: OscillatorType }>> = {
  jump: { hz: 320, to: 620, s: 0.09, type: 'square' },
  whoosh: { hz: 220, to: 140, s: 0.08, type: 'sawtooth' },
  launch: { hz: 180, to: 520, s: 0.14, type: 'triangle' },
  grab: { hz: 400, to: 400, s: 0.05, type: 'square' },
  flip: { hz: 500, to: 250, s: 0.12, type: 'triangle' },
  pickup: { hz: 880, to: 1320, s: 0.08, type: 'sine' },
  hurt: { hz: 160, to: 80, s: 0.16, type: 'sawtooth' },
  boing: { hz: 240, to: 480, s: 0.12, type: 'triangle' },
  pop: { hz: 600, to: 300, s: 0.05, type: 'square' },
  blip: { hz: 700, to: 700, s: 0.04, type: 'sine' },
  win: { hz: 520, to: 1040, s: 0.3, type: 'triangle' },
  lose: { hz: 300, to: 90, s: 0.4, type: 'sawtooth' },
  over: { hz: 260, to: 130, s: 0.35, type: 'triangle' },
  tick: { hz: 1000, to: 1000, s: 0.02, type: 'sine' },
};
export const SOUND_GAIN = 0.12;
/** A pack's file plays at this gain (its WAV peaks at 0.9); the loop sits under the effects. */
export const BANK_GAIN = 0.35;
export const LOOP_GAIN = 0.16;

function defaultFetchBytes(url: string): Promise<ArrayBuffer | null> {
  if (typeof fetch !== 'function') return Promise.resolve(null);
  return fetch(url, { credentials: 'omit' })
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);
}

export class Sounds {
  private ctx: AudioContextLike | null = null;
  private muted: boolean;
  private unlocked = false;
  private readonly make: () => AudioContextLike | null;
  private readonly onPlay: ((slot: string, played: boolean) => void) | null;
  private readonly bank: SoundBank | null;
  private readonly fetchBytes: (url: string) => Promise<ArrayBuffer | null>;
  private readonly buffers = new Map<string, AudioBuffer>();
  private loopBuffer: AudioBuffer | null = null;
  private loopSource: AudioBufferSourceNode | null = null;
  private loopWanted = false;
  private loading = false;
  private readonly musicClock: (() => number) | null;

  constructor(options: SoundsOptions = {}) {
    this.muted = options.muted === true;
    this.musicClock = options.musicClock ?? null;
    this.onPlay = options.onPlay ?? null;
    this.bank = options.bank ?? null;
    this.fetchBytes = options.fetchBytes ?? defaultFetchBytes;
    this.make =
      options.createContext ??
      (() => {
        const Ctor = (globalThis as { AudioContext?: new () => AudioContextLike }).AudioContext;
        try {
          return Ctor ? new Ctor() : null;
        } catch {
          return null;
        }
      });
  }

  /** `locked` before the first play start, then `on` or `muted`; `unsupported` without Web Audio. */
  get state(): 'locked' | 'on' | 'muted' | 'unsupported' {
    if (!this.unlocked) return 'locked';
    if (this.ctx === null) return 'unsupported';
    return this.muted ? 'muted' : 'on';
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Step 7: how many of the bank's files are decoded, and whether the loop is playing. */
  get decoded(): number {
    return this.buffers.size + (this.loopBuffer ? 1 : 0);
  }
  get loopPlaying(): boolean {
    return this.loopSource !== null;
  }

  /** The first play start (the host's Play tap): the context may be made now, and the bank fetched. */
  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    this.ctx = this.make();
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    void this.load();
  }

  private async load(): Promise<void> {
    const ctx = this.ctx;
    if (!this.bank || !ctx || !ctx.decodeAudioData || this.loading) return;
    this.loading = true;
    await Promise.all(
      this.bank.sounds.map(async (sound) => {
        const bytes = await this.fetchBytes(`${this.bank?.base ?? ''}${sound.file}`);
        if (!bytes || !ctx.decodeAudioData) return;
        try {
          const buffer = await ctx.decodeAudioData(bytes);
          if (sound.kind === 'loop') {
            this.loopBuffer = buffer;
            if (this.loopWanted) this.startLoop();
          } else this.buffers.set(sound.id, buffer);
        } catch {
          // A file that does not decode leaves its slot to the blip.
        }
      }),
    );
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stopLoop();
    else if (this.loopWanted) this.startLoop();
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx && this.ctx.state !== 'running' && !this.muted) void this.ctx.resume();
  }

  /** Step 7: the pack's loop under play (`on`) or silent (`off`: the end of a run, a preview). */
  music(on: boolean): void {
    this.loopWanted = on;
    if (on) this.startLoop();
    else this.stopLoop();
  }

  /** v2.0 step 10: the loop from its start again (a new card, a retried attempt: the music in step with the card's clock). */
  restartMusic(): void {
    if (!this.loopWanted) return;
    this.stopLoop();
    this.startLoop();
  }

  /** Where in the loop the card's clock is (seconds), 0 without a clock. */
  loopOffset(duration: number): number {
    const at = this.musicClock?.() ?? 0;
    return duration > 0 && Number.isFinite(at) && at > 0 ? at % duration : 0;
  }

  private startLoop(): void {
    const ctx = this.ctx;
    if (!ctx || !this.loopBuffer || this.loopSource || this.muted || !ctx.createBufferSource) return;
    try {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = this.loopBuffer;
      source.loop = true;
      gain.gain.setValueAtTime(LOOP_GAIN, ctx.currentTime);
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(ctx.currentTime, this.loopOffset(this.loopBuffer.duration));
      this.loopSource = source;
    } catch {
      this.loopSource = null;
    }
  }

  private stopLoop(): void {
    const source = this.loopSource;
    this.loopSource = null;
    if (!source) return;
    try {
      source.stop();
      source.disconnect();
    } catch {
      // Already stopped.
    }
  }

  /** Plays a slot: the pack's file when the bank has one decoded, else the slot's blip; returns whether it was heard. */
  play(slot: string): boolean {
    const voice = (SOUND_SLOTS as ReadonlyArray<string>).includes(slot) ? VOICES[slot as SoundSlot] : null;
    const buffer = this.buffers.get(slot) ?? null;
    const heard = Boolean((voice || buffer) && this.unlocked && this.ctx && !this.muted);
    this.onPlay?.(slot, heard);
    if (!heard || !this.ctx) return false;
    try {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const gain = ctx.createGain();
      gain.connect(ctx.destination);
      if (buffer && ctx.createBufferSource) {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        gain.gain.setValueAtTime(BANK_GAIN, t);
        source.connect(gain);
        source.start(t);
        return true;
      }
      if (!voice) return false;
      const osc = ctx.createOscillator();
      osc.type = voice.type;
      osc.frequency.setValueAtTime(voice.hz, t);
      osc.frequency.linearRampToValueAtTime(voice.to, t + voice.s);
      gain.gain.setValueAtTime(SOUND_GAIN, t);
      gain.gain.linearRampToValueAtTime(0.0001, t + voice.s);
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + voice.s + 0.01);
    } catch {
      return false;
    }
    return true;
  }

  destroy(): void {
    this.stopLoop();
    this.loopWanted = false;
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
  }
}
