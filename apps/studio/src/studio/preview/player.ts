/**
 * The preview editor's live preview (part 5a): plays an edit in the browser, everything in step: <video> elements for
 * the play take and the face clips, an <audio> for the voice-over, WebAudio for the music and every level (through
 * gain nodes, which also work where a media element's volume is fixed, as on iPhones). It does not need to be frame
 * perfect: the server makes the final video from the same edit list.
 *
 * The stage is a 9:16 box; the game fills it (cover or contain), a face piece fills it (before and after) or sits in
 * the bubble (PREVIEW_BUBBLE, the edit's corner), mirrored when the piece says so.
 */
import { musicGain, PREVIEW_BUBBLE, PREVIEW_FADE_OUT_MS, previewTrack, type PreviewEdit } from '@sap/shared/preview';
import { pieceAt, span } from './timeline';

export interface StageMedia { id: string; url: string; kind: 'game' | 'face' | 'voice' }

/** Where the bubble sits, in fractions of the stage (left, top, size as a share of the width). */
export function bubbleBox(corner: NonNullable<PreviewEdit['bubble']>['corner'], aspect = 854 / 480): { left: number; top: number; size: number } {
  const d = PREVIEW_BUBBLE.diameter, m = PREVIEW_BUBBLE.margin;
  const left = corner.endsWith('left') ? m : 1 - m - d;
  const topPx = corner.startsWith('top') ? m : aspect - m - d; // in widths
  return { left, top: topPx / aspect, size: d };
}

export const musicUrl = (file: string): string => `${(import.meta.env?.BASE_URL as string | undefined) ?? '/'}preview-music/${file}`;

const DRIFT_S = 0.3;

export class PreviewPlayer {
  private els = new Map<string, HTMLMediaElement>();
  private kinds = new Map<string, StageMedia['kind']>();
  private ctx: AudioContext | null = null;
  private gains = new Map<string, GainNode>();
  private master: GainNode | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private musicNode: AudioBufferSourceNode | null = null;
  private musicOut: GainNode | null = null;
  private raf = 0;
  private perf0 = 0;
  private t0 = 0;
  private primed = false;
  playing = false;
  /** While a voice-over is recorded: the preview plays without sound. */
  silent = false;
  onTime: (ms: number, playing: boolean) => void = () => {};

  constructor(private stage: HTMLElement, private edit: PreviewEdit, media: StageMedia[]) {
    for (const m of media) this.addMedia(m);
    this.render(0);
  }

  addMedia(m: StageMedia): void {
    if (this.els.has(m.id)) return;
    const el = document.createElement(m.kind === 'voice' ? 'audio' : 'video');
    el.src = m.url;
    el.preload = 'auto';
    el.crossOrigin = null;
    if (el instanceof HTMLVideoElement) { el.playsInline = true; el.setAttribute('playsinline', ''); el.disablePictureInPicture = true; }
    el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;visibility:hidden;pointer-events:none;background:#000';
    el.dataset.media = m.id;
    el.dataset.kind = m.kind;
    this.stage.appendChild(el);
    this.els.set(m.id, el);
    this.kinds.set(m.id, m.kind);
    if (this.ctx) this.route(m.id, el);
    // A recording that arrives after the player was made shows its frame at once.
    this.render(this.time(), true);
  }

  setEdit(edit: PreviewEdit): void {
    this.edit = edit;
    const t = Math.min(this.time(), edit.durationMs);
    if (this.playing) this.startMusic(t);
    this.render(t);
  }

  time(): number {
    return this.playing ? this.t0 + (performance.now() - this.perf0) : this.t0;
  }

  /** Call from a tap: the first one unlocks sound (and, on iPhones, each media element). */
  play(fromMs = this.t0): void {
    this.ensureAudio();
    if (!this.primed) {
      this.primed = true;
      for (const el of this.els.values()) { const p = el.play(); if (p) p.then(() => el.pause(), () => undefined); }
    }
    void this.ctx?.resume();
    this.t0 = fromMs >= this.edit.durationMs ? 0 : Math.max(0, fromMs);
    this.perf0 = performance.now();
    this.playing = true;
    for (const el of this.els.values()) el.pause();
    this.startMusic(this.t0);
    this.render(this.t0, true);
    cancelAnimationFrame(this.raf);
    const tick = () => {
      if (!this.playing) return;
      const t = this.time();
      if (t >= this.edit.durationMs) { this.pause(); this.seek(0); return; }
      this.render(t);
      this.onTime(t, true);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
    this.onTime(this.t0, true);
  }

  pause(): void {
    if (this.playing) this.t0 = Math.min(this.time(), this.edit.durationMs);
    this.playing = false;
    cancelAnimationFrame(this.raf);
    for (const el of this.els.values()) el.pause();
    this.stopMusic();
    this.onTime(this.t0, false);
  }

  seek(ms: number): void {
    const t = Math.max(0, Math.min(ms, this.edit.durationMs));
    if (this.playing) { this.play(t); return; }
    this.t0 = t;
    this.render(t, true);
    this.onTime(t, false);
  }

  destroy(): void {
    this.pause();
    for (const el of this.els.values()) { el.removeAttribute('src'); el.load(); el.remove(); }
    this.els.clear();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  // ---------- sound ----------

  private ensureAudio(): void {
    if (this.ctx) return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    for (const [id, el] of this.els) this.route(id, el);
  }

  private route(id: string, el: HTMLMediaElement): void {
    if (!this.ctx || !this.master || this.gains.has(id)) return;
    try {
      const src = this.ctx.createMediaElementSource(el);
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(this.master);
      this.gains.set(id, g);
    } catch { /* this element plays at its own level */ }
  }

  private loadMusic(id: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(id);
    if (!p) {
      const track = previewTrack(id);
      const ctx = this.ctx;
      p = track && ctx
        ? fetch(musicUrl(track.file)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).catch(() => null)
        : Promise.resolve(null);
      this.buffers.set(id, p);
    }
    return p;
  }

  private startMusic(t: number): void {
    this.stopMusic();
    const m = this.edit.music;
    if (!m || !this.ctx || !this.master) return;
    const ctx = this.ctx, master = this.master, at = performance.now();
    void this.loadMusic(m.id).then((buf) => {
      if (!buf || !this.playing || this.edit.music?.id !== m.id || this.ctx !== ctx) return;
      this.stopMusic();
      const late = performance.now() - at;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(master);
      src.start(0, Math.min(buf.duration, (m.offsetMs + t + late) / 1000));
      this.musicNode = src; this.musicOut = g;
    });
  }

  private stopMusic(): void {
    try { this.musicNode?.stop(); } catch { /* not started */ }
    this.musicNode?.disconnect();
    this.musicNode = null; this.musicOut = null;
  }

  private level(id: string, v: number): void {
    const g = this.gains.get(id);
    if (g) g.gain.value = v;
    else { const el = this.els.get(id); if (el) el.volume = Math.max(0, Math.min(1, v)); }
  }

  // ---------- picture and sync ----------

  private sync(el: HTMLMediaElement, sourceS: number, run: boolean, hard: boolean): void {
    if (hard || Math.abs(el.currentTime - sourceS) > DRIFT_S) { try { el.currentTime = sourceS; } catch { /* not seekable yet */ } }
    if (run && el.paused) void el.play().catch(() => undefined);
    if (!run && !el.paused) el.pause();
  }

  private render(t: number, hard = false): void {
    const e = this.edit;
    const run = this.playing;
    const now = pieceAt(e, t);
    const fade = Math.max(0, Math.min(1, (e.durationMs - t) / PREVIEW_FADE_OUT_MS));
    const mute = this.silent ? 0 : fade;
    const box = e.bubble ? bubbleBox(e.bubble.corner) : null;
    const inGame = t >= e.game.atMs && t < e.game.atMs + span(e.game);

    for (const [id, el] of this.els) {
      const kind = this.kinds.get(id);
      const style = (el as HTMLElement).style;
      if (kind === 'game') {
        const shown = id === e.game.media;
        const active = shown && inGame;
        style.visibility = shown && (now.screen === 'game' || !run) ? 'visible' : 'hidden';
        style.objectFit = e.game.fit;
        style.zIndex = '1';
        const sourceS = (e.game.inMs + Math.max(0, Math.min(span(e.game), t - e.game.atMs))) / 1000;
        if (shown) this.sync(el, sourceS, run && active, hard);
        else if (!el.paused) el.pause();
        this.level(id, shown && active ? e.game.volume * mute : 0);
      } else if (kind === 'face') {
        const piece = now.face && now.face.media === id ? now.face : null;
        if (piece) {
          style.visibility = 'visible';
          style.zIndex = '2';
          style.transform = piece.mirror ? 'scaleX(-1)' : '';
          if (e.layout === 'bubble' && box) {
            style.inset = 'auto';
            style.left = `${box.left * 100}%`; style.top = `${box.top * 100}%`;
            style.width = `${box.size * 100}%`; style.height = 'auto'; style.aspectRatio = '1';
            style.borderRadius = '50%';
            style.boxShadow = '0 0 0 3px #fff';
          } else {
            style.inset = '0'; style.left = '0'; style.top = '0'; style.width = '100%'; style.height = '100%'; style.aspectRatio = '';
            style.borderRadius = '0'; style.boxShadow = '';
          }
          this.sync(el, (piece.inMs + (t - piece.atMs)) / 1000, run, hard);
          this.level(id, piece.volume * mute);
        } else {
          style.visibility = 'hidden';
          // The next piece of this clip, ready at its first frame.
          const next = e.face.find((f) => f.media === id && f.atMs > t);
          if (!el.paused) el.pause();
          if (next && next.atMs - t < 700) this.sync(el, next.inMs / 1000, false, false);
          this.level(id, 0);
        }
      } else {
        const v = e.voiceOver && e.voiceOver.media === id ? e.voiceOver : null;
        const on = !!v && t >= v.atMs && t < v.atMs + span(v);
        if (v) this.sync(el, (v.inMs + Math.max(0, t - v.atMs)) / 1000, run && on, hard);
        else if (!el.paused) el.pause();
        this.level(id, on && v ? v.volume * mute : 0);
      }
    }
    if (this.musicOut && e.music) {
      const track = previewTrack(e.music.id);
      this.musicOut.gain.value = track ? musicGain(track, e.music.volume) * mute : 0;
    }
  }
}
