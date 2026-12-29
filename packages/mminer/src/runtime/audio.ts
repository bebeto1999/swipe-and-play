import type { SynthPreset } from '../core/schema';
import { noteFreq, playNote, type NoteOptions } from './notes';

/**
 * Synthesised sounds (no files) plus decoded imports. The synth presets ship in every export for
 * free; imported audio adds its bytes.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  buffers = new Map<string, AudioBuffer>();
  loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode }>();
  muted = false;
  /** Held by a game feed: the context sleeps and is not woken by sounds or taps until resume(). */
  private suspended = false;

  private ensure(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
    }
    if (!this.suspended) this.rouse();
    return this.ctx;
  }

  /** Wakes the context from any sleep: an iPhone also has 'interrupted' (a call, a locked screen), which not every browser's types know. */
  private rouse() {
    if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume().catch(() => undefined);
  }

  /** The context and the node every sound goes into, made and woken if need be; null where there is no sound. */
  output(): { ctx: AudioContext; master: GainNode } | null {
    const ctx = this.ensure();
    return ctx && this.master ? { ctx, master: this.master } : null;
  }

  /** Call from a user gesture so iOS lets audio play. */
  unlock() { this.ensure(); }

  async load(key: string, data: ArrayBuffer): Promise<void> {
    const ctx = this.ensure();
    if (!ctx) return;
    try {
      const buf = await ctx.decodeAudioData(data.slice(0));
      this.buffers.set(key, buf);
    } catch { /* unsupported file; ignore */ }
  }

  play(key: string, volume = 1, loop = false): void {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.master || this.muted) return;
    const buf = this.buffers.get(key);
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = loop;
    const g = ctx.createGain(); g.gain.value = volume;
    src.connect(g).connect(this.master);
    src.start();
    if (loop) { this.stop(key); this.loops.set(key, { src, gain: g }); }
  }

  stop(key: string) {
    const l = this.loops.get(key);
    if (l) { try { l.src.stop(); } catch { /* already stopped */ } this.loops.delete(key); }
  }

  stopAll() { for (const k of [...this.loops.keys()]) this.stop(k); }

  /** Holds all sound (a feed's pause): the context sleeps, so even sounds already playing stop where they are. */
  suspend() {
    this.suspended = true;
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend().catch(() => undefined);
  }

  resume() {
    this.suspended = false;
    this.rouse();
  }

  close() { this.stopAll(); if (this.ctx) { void this.ctx.close().catch(() => undefined); this.ctx = null; this.master = null; } }

  /** A pitched note ("C4", MIDI number or Hz) for tunes and bass lines (see notes.ts). */
  note(pitch: string | number, seconds = 0.2, opts: NoteOptions = {}): void {
    if (this.muted) return;
    const f = noteFreq(pitch);
    const ctx = this.ensure();
    if (!f || !ctx || !this.master) return;
    playNote(ctx, this.master, f, seconds, opts);
  }

  synth(preset: SynthPreset, volume = 1): void {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.master || this.muted) return;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = volume;
    out.connect(this.master);
    const tone = (freq: number, type: OscillatorType, start: number, dur: number, gainV = 0.5, slideTo?: number) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t + start);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + start + dur);
      g.gain.setValueAtTime(0.0001, t + start);
      g.gain.exponentialRampToValueAtTime(gainV, t + start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
      o.connect(g).connect(out); o.start(t + start); o.stop(t + start + dur + 0.05);
    };
    const noise = (start: number, dur: number, gainV = 0.4, filterHz = 2000, q = 1) => {
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const s = ctx.createBufferSource(); s.buffer = b;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = filterHz; f.Q.value = q;
      const g = ctx.createGain(); g.gain.setValueAtTime(gainV, t + start); g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
      s.connect(f).connect(g).connect(out); s.start(t + start); s.stop(t + start + dur + 0.02);
    };
    switch (preset) {
      case 'point': tone(880, 'sine', 0, 0.12, 0.5); tone(1320, 'sine', 0.1, 0.25, 0.5); break;
      case 'hit': noise(0, 0.08, 0.7, 1800, 0.8); tone(220, 'triangle', 0, 0.06, 0.4, 90); break;
      case 'whoosh': noise(0, 0.25, 0.35, 900, 0.5); break;
      case 'cheer': noise(0, 1.2, 0.25, 1200, 0.3); noise(0.2, 1.0, 0.2, 700, 0.3); break;
      case 'crowd': noise(0, 2.5, 0.12, 600, 0.2); break;
      case 'click': tone(1200, 'square', 0, 0.03, 0.2); break;
      case 'fail': tone(300, 'sawtooth', 0, 0.25, 0.35, 120); break;
      case 'jump': tone(300, 'square', 0, 0.18, 0.3, 700); break;
      case 'coin': tone(988, 'square', 0, 0.08, 0.3); tone(1319, 'square', 0.08, 0.2, 0.3); break;
      case 'pop': tone(500, 'sine', 0, 0.07, 0.45, 150); break;
      case 'smash': noise(0, 0.14, 0.9, 2600, 0.7); tone(160, 'sawtooth', 0, 0.16, 0.45, 55); tone(90, 'sine', 0.02, 0.25, 0.6, 40); break;
      case 'place': tone(240, 'triangle', 0, 0.06, 0.5, 170); noise(0, 0.05, 0.35, 900, 1.2); break;
      case 'clear': {
        // A rising arpeggio with a shimmer on top.
        [523, 659, 784, 1047].forEach((f, i) => tone(f, 'triangle', i * 0.05, 0.22, 0.32));
        noise(0.05, 0.35, 0.18, 5200, 0.6);
        break;
      }
      case 'combo': {
        [659, 784, 988, 1319, 1568].forEach((f, i) => tone(f, 'square', i * 0.045, 0.16, 0.18));
        tone(196, 'sine', 0, 0.4, 0.45, 392);
        break;
      }
      case 'over': [392, 330, 262, 196].forEach((f, i) => tone(f, 'triangle', i * 0.16, 0.3, 0.35)); break;
      case 'select': tone(660, 'sine', 0, 0.05, 0.3); tone(990, 'sine', 0.04, 0.08, 0.25); break;
      case 'whistle': tone(2100, 'sine', 0, 0.12, 0.35, 2300); tone(2300, 'sine', 0.14, 0.35, 0.35, 2150); break;
    }
  }
}
