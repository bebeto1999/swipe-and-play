/**
 * Game sound (step 19): the short effects a game's sound slots name (WAV files from the built-in
 * library, or a creator's own later), played through Web Audio. The policy lives here and in the
 * Player, never in a template:
 *
 * - Nothing exists before `unlock()`: no AudioContext, no fetch, no sound. The Player unlocks on its
 *   first `start('play')`, which the host only sends on the player's Play tap (the gesture; the feed
 *   delegates autoplay to the frame with `allow="autoplay"`). A preview never unlocks, so the feed's
 *   previews are silent.
 * - A context the browser starts suspended (no gesture reached this frame) resumes on the next
 *   pointer, touch or key gesture in the frame.
 * - `setMuted(true)` silences it at once (the context suspends) and keeps it so across restarts: the
 *   hook a mute toggle will use. Muted from the start (`muted: true`), unlock creates nothing.
 * - Pause suspends the context, resume resumes it; `destroy` closes it.
 * - A sound asked for before its file is decoded is dropped, never queued: a late effect is worse
 *   than none.
 */

/** The parts of a buffer source the bank uses. */
export interface AudioSourceLike {
  buffer: unknown;
  connect(destination: unknown): unknown;
  start(when?: number): void;
}

/** The parts of Web Audio's AudioContext the bank uses (a fake stands in for it in unit tests). */
export interface AudioContextLike {
  readonly state: string;
  readonly currentTime: number;
  readonly destination: unknown;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
  decodeAudioData(data: ArrayBuffer): Promise<unknown>;
  createBufferSource(): AudioSourceLike;
  createGain(): { gain: { value: number }; connect(destination: unknown): unknown };
}

export type SoundState = 'locked' | 'on' | 'muted' | 'unsupported' | 'closed';

export interface SoundBankOptions {
  /** Sound slot id to an absolute URL. */
  urls: Readonly<Record<string, string>>;
  muted?: boolean;
  /** Master volume, 0..1 (default `SOUND_VOLUME`). */
  volume?: number;
  /** Makes the audio context; null when the browser has none. Injectable for tests. */
  createContext?: () => AudioContextLike | null;
  /** Fetches a file's bytes; null on failure. Injectable for tests. */
  load?: (url: string) => Promise<ArrayBuffer | null>;
  /** Where a gesture resumes a suspended context (default: `window` when there is one). */
  gestureTarget?: EventTarget | null;
  /** Sees every request: the slot, and whether a sound started. For the player page's debug hook. */
  onPlay?: (slot: string, played: boolean) => void;
}

export const SOUND_VOLUME = 0.6;
/** The gestures that let a frame start audio (user activation events). */
export const GESTURE_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const;

type Constructor = new () => AudioContextLike;

export function defaultCreateContext(): AudioContextLike | null {
  const scope = globalThis as unknown as { AudioContext?: Constructor; webkitAudioContext?: Constructor };
  const Ctor = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

async function defaultLoad(url: string): Promise<ArrayBuffer | null> {
  try {
    const response = await fetch(url, { credentials: 'omit' });
    return response.ok ? await response.arrayBuffer() : null;
  } catch {
    return null;
  }
}

const quiet = (promise: Promise<unknown> | undefined) => void promise?.catch(() => undefined);

export class SoundBank {
  private readonly urls: Readonly<Record<string, string>>;
  private readonly volume: number;
  private readonly createContext: () => AudioContextLike | null;
  private readonly load: (url: string) => Promise<ArrayBuffer | null>;
  private readonly gestureTarget: EventTarget | null;
  private readonly onPlay: ((slot: string, played: boolean) => void) | null;
  private readonly buffers = new Map<string, unknown>();
  private context: AudioContextLike | null = null;
  private output: unknown = null;
  private unlocked = false;
  private muted: boolean;
  private unsupported = false;
  private closed = false;
  private listening = false;

  constructor(options: SoundBankOptions) {
    this.urls = options.urls;
    this.muted = options.muted === true;
    this.volume = Math.min(1, Math.max(0, options.volume ?? SOUND_VOLUME));
    this.createContext = options.createContext ?? defaultCreateContext;
    this.load = options.load ?? defaultLoad;
    this.gestureTarget = options.gestureTarget !== undefined ? options.gestureTarget : typeof window === 'undefined' ? null : window;
    this.onPlay = options.onPlay ?? null;
  }

  get state(): SoundState {
    if (this.closed) return 'closed';
    if (this.unsupported) return 'unsupported';
    if (!this.unlocked) return 'locked';
    return this.muted ? 'muted' : 'on';
  }

  /** Whether sound is off (step 32: the player's setting, `sap:sound`), locked or not. */
  get isMuted(): boolean {
    return this.muted;
  }

  /** The audio context's own state (`running`, `suspended`), or null before there is one. */
  get contextState(): string | null {
    return this.context?.state ?? null;
  }

  /** How many sound files are decoded and ready. */
  get ready(): number {
    return this.buffers.size;
  }

  /** Sound may start: called on the Play tap (or a gesture). Creates the context and loads the files once. */
  unlock(): void {
    if (this.closed) return;
    this.unlocked = true;
    if (!this.muted) this.wake();
  }

  /** Plays a slot's sound once, `delay` seconds from now. True when a sound started. */
  play(slot: string, delay = 0): boolean {
    const buffer = this.buffers.get(slot);
    const context = this.context;
    const played = this.state === 'on' && context !== null && buffer !== undefined;
    if (played) {
      try {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(this.output ?? context.destination);
        source.start(context.currentTime + Math.max(0, delay));
      } catch {
        this.onPlay?.(slot, false);
        return false;
      }
    }
    this.onPlay?.(slot, played);
    return played;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) quiet(this.context?.suspend());
    else if (this.unlocked) this.wake();
  }

  /** The game paused: silence without dropping anything. */
  suspend(): void {
    quiet(this.context?.suspend());
  }

  /** The game resumed. */
  resume(): void {
    if (this.state === 'on') quiet(this.context?.resume());
  }

  destroy(): void {
    this.closed = true;
    this.stopListening();
    quiet(this.context?.close());
    this.context = null;
    this.buffers.clear();
  }

  /** Makes the context on first use, loads every file once, resumes it, and listens for gestures while it stays suspended. */
  private wake(): void {
    if (this.unsupported || this.closed) return;
    if (!this.context) {
      const context = this.createContext();
      if (!context) {
        this.unsupported = true;
        return;
      }
      this.context = context;
      try {
        const gain = context.createGain();
        gain.gain.value = this.volume;
        gain.connect(context.destination);
        this.output = gain;
      } catch {
        this.output = null;
      }
      for (const [slot, url] of Object.entries(this.urls)) void this.fetchSlot(context, slot, url);
    }
    if (this.context.state !== 'running') quiet(this.context.resume());
    this.listen();
  }

  private async fetchSlot(context: AudioContextLike, slot: string, url: string): Promise<void> {
    const bytes = await this.load(url);
    if (!bytes || this.closed || this.context !== context) return;
    try {
      const buffer = await context.decodeAudioData(bytes);
      if (!this.closed && this.context === context) this.buffers.set(slot, buffer);
    } catch {
      // A file that does not decode stays silent; the game plays on.
    }
  }

  private readonly onGesture = () => {
    if (this.state !== 'on' || !this.context) return;
    if (this.context.state === 'running') this.stopListening();
    else quiet(this.context.resume().then(() => (this.context?.state === 'running' ? this.stopListening() : undefined)));
  };

  private listen(): void {
    if (this.listening || !this.gestureTarget || this.context?.state === 'running') return;
    this.listening = true;
    for (const type of GESTURE_EVENTS) this.gestureTarget.addEventListener(type, this.onGesture, { passive: true, capture: true });
  }

  private stopListening(): void {
    if (!this.listening || !this.gestureTarget) return;
    this.listening = false;
    for (const type of GESTURE_EVENTS) this.gestureTarget.removeEventListener(type, this.onGesture, { capture: true });
  }
}
