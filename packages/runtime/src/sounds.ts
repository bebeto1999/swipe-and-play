import { SOUND_SLOTS, type SoundSlot } from './stickers';

/**
 * The sound slot per input and per effect (v2.0 step 4): the simulation names a slot (`sound` events) and the
 * player plays it here. The pack's six sounds (step 7) will fill the slots with files; until then each slot
 * is a short synthesised blip (one oscillator, a few tens of milliseconds) so a tap, a pickup and a hit are
 * heard apart. Heard only in play mode after the first gesture, never in a preview; muted by the host's
 * `sap:sound`. Injectable for tests (`play` records). Nothing here touches the simulation.
 */
export interface SoundsOptions {
  muted?: boolean;
  /** A context maker, injectable; absent: the window's AudioContext, or none (silent). */
  createContext?: () => AudioContextLike | null;
  /** Sees every request (slot, heard or not): the player page's debug log. */
  onPlay?: (slot: string, played: boolean) => void;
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

export class Sounds {
  private ctx: AudioContextLike | null = null;
  private muted: boolean;
  private unlocked = false;
  private readonly make: () => AudioContextLike | null;
  private readonly onPlay: ((slot: string, played: boolean) => void) | null;

  constructor(options: SoundsOptions = {}) {
    this.muted = options.muted === true;
    this.onPlay = options.onPlay ?? null;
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

  /** The first play start (the host's Play tap): the context may be made now. */
  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    this.ctx = this.make();
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx && this.ctx.state !== 'running' && !this.muted) void this.ctx.resume();
  }

  /** Plays a slot's blip; returns whether it was heard. */
  play(slot: string): boolean {
    const voice = (SOUND_SLOTS as ReadonlyArray<string>).includes(slot) ? VOICES[slot as SoundSlot] : null;
    const heard = Boolean(voice && this.unlocked && this.ctx && !this.muted);
    this.onPlay?.(slot, heard);
    if (!heard || !voice || !this.ctx) return false;
    try {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime;
      osc.type = voice.type;
      osc.frequency.setValueAtTime(voice.hz, t);
      osc.frequency.linearRampToValueAtTime(voice.to, t + voice.s);
      gain.gain.setValueAtTime(SOUND_GAIN, t);
      gain.gain.linearRampToValueAtTime(0.0001, t + voice.s);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + voice.s + 0.01);
    } catch {
      return false;
    }
    return true;
  }

  destroy(): void {
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
  }
}
