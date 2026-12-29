/**
 * The music of a running game: one of our songs at a time (library/songs.ts), looped under the whole run, and the clock
 * that counts its beats for rules, behaviours and scripts.
 *
 * The clock belongs to the game, not to the sound. It grows with every tick that is not paused, so beats also come in a
 * preview, with the sound off, without a loudspeaker and while the file is still on its way. While the song is heard the
 * clock is drawn softly to what the player hears. The sound joins the clock, never the other way round: late, after a
 * pause, with the sound on again, it comes in at the place where the clock is.
 *
 * The file is asked for once a run has drawn its first pictures, never for a preview, with the sound off or, in a feed,
 * with the phone's data saver on. Without it the game plays on in silence. Songs keep to their own buffers: those of
 * AudioEngine are named by the creator's asset ids, and an imported sound could take a song's name there.
 */
import type { Project } from '../core/schema';
import { musicLevel, songBpm, songById, songPath, songsNamedIn, type Song } from '../library/songs';
import type { AudioEngine } from './audio';
import type { BootOptions } from './bridge';
import { decodeSong, playLoop, type LoadedSong, type PlayingLoop } from './loop';

// ---------- counting beats ----------

/** Where the beat is, for rules (rules.ts): beat 0 is the start of the run, or of the song a rule changed to. */
export interface BeatClock {
  /** Beats since beat 0, with fractions. It never runs backwards within one `turn`. */
  readonly beat: number;
  readonly bpm: number;
  /** Where the second half of a beat falls: 0.5 is straight, more swings. */
  readonly swing: number;
  /** Goes up by one each time the count begins anew. */
  readonly turn: number;
}

/** `every` as a rule or a setting stores it: half a beat, or so many beats; one beat when it makes no sense. */
const stepOf = (every: number) => (every >= 1 ? every : every > 0 ? 0.5 : 1);

/** How many times "every so many beats" has come since beat 0 (beat 0 itself does not count). */
export function beatsDone(beat: number, every: number, swing = 0.5): number {
  const step = stepOf(every);
  if (step >= 1) return Math.floor(beat / step);
  const whole = Math.floor(beat);
  return whole * 2 + (beat - whole >= swing ? 1 : 0);
}

/** How many beats ago "every so many beats" came last, and in how many it comes next. */
export function aroundBeat(beat: number, every: number, swing = 0.5): { since: number; until: number } {
  const step = stepOf(every);
  if (step >= 1) { const since = beat - Math.floor(beat / step) * step; return { since, until: step - since }; }
  const part = beat - Math.floor(beat);
  return part < swing ? { since: part, until: swing - part } : { since: part - swing, until: 1 - part };
}

/** What a game without music counts. */
const SILENT_BPM = 120;

// ---------- the player ----------

export type MusicMode = 'play' | 'preview';

/** The script API's view of the music (`game.music`). */
export interface MusicApi {
  /** The id of the song that plays, or '' for none. */
  readonly song: string;
  /** Beats since the run began (or since the song changed), with fractions. */
  readonly beat: number;
  /** Beats a minute: the song's, 120 without one. */
  readonly bpm: number;
  /** Another of our songs from now on. The one that plays already goes on, unless `restart` is true. */
  play(id: string, restart?: boolean): void;
  /** Fades the music out. */
  stop(seconds?: number): void;
}

/** A song that sounds. `at` is the clock at the moment it was started, plus the way to the loudspeaker. */
interface Voice { loop: PlayingLoop; out: GainNode; at: number; endsAt: number }

/** The run draws this many pictures before it asks for its song. */
const FIRST_PICTURES = 3;
/** How many other songs of the game are fetched ahead, so a change is heard at once; the rest come when they are asked for. */
const AHEAD = 3;
/** Decoded songs kept: one takes about 6 MB for 30 s. */
const DECODED = 2;
/** Further off than this (seconds) the soft pull would take too long. */
const FAR = 0.25;
/** Fades, in seconds: the first notes of a run, a return in the middle, a stop for a pause, one song giving way to another, the end of a run. */
const SOFT_IN = 0.6, BACK_IN = 0.1, OUT = 0.05, AWAY = 0.3, END = 0.9;

/** Seconds from the audio clock to the ear; some browsers do not say, or say 0. */
function way(ctx: AudioContext): number {
  const l = ctx.outputLatency;
  return l > 0 && l < 1 ? l : (ctx.baseLatency || 0) + 0.02;
}

function savesData(): boolean {
  return typeof navigator !== 'undefined' && (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

/** `priority` low: behind everything the game itself still loads. */
async function read(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url, { priority: 'low' });
  if (!r.ok) throw new Error(`The song did not come (${r.status})`);
  return r.arrayBuffer();
}

export type MusicOptions = Pick<BootOptions, 'target' | 'studio' | 'headless' | 'songs'>;

export class Music implements BeatClock {
  /** Counts the starts of the clock (BeatClock). */
  turn = 0;
  /** The run is over: its song has faded out. */
  over = false;
  /** The run is over, also when another song plays behind its results by now. Only a new run changes it. */
  ended = false;
  private mode: MusicMode = 'preview';
  /** The song the clock counts, heard or not. */
  private current: Song | null = null;
  private stopped = false;
  /** Seconds since beat 0, as the player hears them. */
  private time = 0;
  /** Runs since the page opened: each one enters the song at another place. */
  private run = 0;
  private pictures = 0;
  private paused = false;
  private held = false;
  private gone = false;
  /** The song has not been heard yet, or joins in the middle for want of its file: it comes in softly. */
  private soft = true;
  private voice: Voice | null = null;
  /** Songs on their way out. */
  private leaving: Voice[] = [];
  /** The audio clock when it was read last, and the seconds of play since it moved: it counts in jumps. */
  private seen = -1;
  private since = 0;
  private files = new Map<string, ArrayBuffer>();
  private decoded = new Map<string, LoadedSong>();
  private coming = new Set<string>();
  /** Did not come or cannot be read: silence, until the next run or until the sound comes on again. */
  private failed = new Set<string>();
  private named: Song[] | null = null;

  constructor(private audio: AudioEngine, private project: Project, private opts: MusicOptions = {}, private report: (text: string) => void = () => undefined) {}

  // ---------- what others read ----------

  get beat() { return (this.time * this.bpm) / 60; }
  get bpm() { return this.current ? songBpm(this.current) : SILENT_BPM; }
  get swing() { return this.current?.swing ?? 0.5; }
  /** The id of the song that plays, or ''. */
  get song() { return this.current && !this.stopped && !this.over ? this.current.id : ''; }

  // ---------- what the game says ----------

  /** A new run (or demo): the game's own song from the next of its entries, the count from beat 0. Before the scene loads, so a rule there can change it. */
  begin(mode: MusicMode): void {
    const own = this.project.settings?.music?.song;
    this.mode = mode;
    if (mode === 'play') this.run++;
    else this.decoded.clear();
    this.stopped = this.over = this.ended = false;
    this.pictures = 0;
    this.failed.clear();
    this.count(songById(own) ?? null);
    this.soft = true;
    if (own && !this.current) this.report(`No song called ${String(own)}`);
  }

  /** Another song from now on, for the rest of the run. Nothing happens when it plays already, unless `restart`. */
  change(id: unknown, restart = false): void {
    const song = songById(id);
    if (!song) { this.report(id ? `No song called ${String(id)}` : 'No song chosen'); return; }
    if (song.id === this.song && !restart) return;
    // In a feed the next run is a start of the feed's; a page of its own may play music behind its results.
    if (this.over && this.opts.target === 'swipeandplay') return;
    this.stopped = this.over = false;
    this.count(song);
    this.soft = !this.decoded.has(song.id);
  }

  /** Fades the music out; the beats go on. */
  stop(seconds = 1): void {
    this.stopped = true;
    this.away(seconds >= 0 ? Math.min(seconds, 30) : 1);
  }

  /** The run is over: the song fades out, whatever happens to the game meanwhile, and is not heard again before the next run. */
  runOver(): void {
    this.over = this.ended = true;
    this.away(END);
  }

  /** The sound went off or on (AudioEngine.muted): silent at once; the clock goes on, and the song comes back where it is by then. */
  mute(on: boolean): void {
    if (!on) this.failed.clear();
    this.sync();
    if (on) this.away(OUT);
  }

  /** The whole game stands still: held by the feed, or its page is hidden. No tick comes meanwhile. */
  hold(on: boolean): void {
    this.held = on;
    this.sync();
    // The sound may have fallen asleep in the middle of a fade: the rest of it is not to be heard when it wakes.
    if (on) this.away(OUT); else this.cut();
  }

  /** Every picture of the game, also while it is paused; `dt` in seconds of real time (slow motion does not slow the song). */
  tick(dt: number, paused: boolean): void {
    this.paused = paused;
    this.pictures++;
    if (!paused) this.time += this.step(dt);
    this.sync();
    this.load();
    const now = this.audio.ctx?.currentTime ?? 0;
    if (this.leaving.length) this.leaving = this.leaving.filter((v) => { if (now < v.endsAt) return true; v.out.disconnect(); return false; });
  }

  destroy(): void {
    this.gone = true;
    this.leave(0);
    this.cut();
    this.current = null;
    this.files.clear(); this.decoded.clear();
  }

  // ---------- the clock ----------

  private count(song: Song | null) {
    this.away(AWAY);
    this.current = song;
    this.time = 0;
    this.turn++;
  }

  /** Seconds into the loop at which this run enters. */
  private entry(song: Song): number {
    const bar = song.entries[Math.max(0, this.run - 1) % song.entries.length];
    return (bar * (song.to - song.from)) / song.bars;
  }

  /** How far the clock goes on in a tick: its own time, and a little of what it is off from the song that is heard. */
  private step(dt: number): number {
    const v = this.voice, ctx = this.audio.ctx;
    if (!v || ctx?.state !== 'running') return dt;
    if (ctx.currentTime !== this.seen) { this.seen = ctx.currentTime; this.since = 0; } else this.since += dt;
    const heard = v.at + (this.seen - v.loop.startedAt) + this.since - way(ctx);
    const miss = heard - (this.time + dt);
    // The sound fell behind (a call, a sleeping loudspeaker): it starts again at the clock's place, for the clock never goes back.
    if (miss < -FAR) { this.leave(OUT); return dt; }
    // The pictures stood still while the song went on (a level loading): the clock catches up, and the song has no gap.
    if (miss > FAR) return dt + miss;
    // Never more than dt backwards, as FAR * 4 is 1.
    return dt + miss * (1 - Math.exp(-4 * dt));
  }

  // ---------- the sound ----------

  /** Starts or stops the song as the state of the game asks. */
  private sync() {
    const song = this.current;
    if (!song || this.over || this.stopped || this.paused || this.held || this.audio.muted) { this.leave(OUT); return; }
    const { ctx, master } = this.audio, loaded = this.decoded.get(song.id);
    if (this.voice || !loaded || !ctx || !master || ctx.state !== 'running') return;
    const at = this.time + way(ctx);
    const out = ctx.createGain();
    out.connect(master);
    const loop = playLoop(ctx, out, loaded, { at: this.entry(song) + at, volume: musicLevel(this.project.settings.music?.volume), fadeIn: this.soft ? SOFT_IN : BACK_IN });
    this.voice = { loop, out, at, endsAt: Infinity };
    this.seen = -1;
    this.soft = false;
  }

  /** The song that sounds fades out on the audio clock, so it needs no more ticks. One that left already keeps its own fade. */
  private leave(seconds: number) {
    const v = this.voice;
    if (!v) return;
    this.voice = null;
    v.loop.stop(seconds);
    v.endsAt = (this.audio.ctx?.currentTime ?? 0) + seconds + OUT;
    this.leaving.push(v);
    if (this.audio.ctx?.state !== 'running') this.cut();
  }

  /** `leave` for all there is: a song still in a slow fade is gone as soon, so it sounds under no other song, no results and no sound that is off. */
  private away(seconds: number) {
    this.leave(seconds);
    const end = (this.audio.ctx?.currentTime ?? 0) + seconds + OUT;
    for (const v of this.leaving) if (v.endsAt > end) { v.loop.stop(seconds); v.endsAt = end; }
  }

  private cut() {
    for (const v of this.leaving) v.out.disconnect();
    this.leaving = [];
  }

  // ---------- the files ----------

  /** Asks for what is missing: the song of now, then, once that one sounds, some of the others the game names. */
  private load() {
    if (this.mode !== 'play' || this.over || this.pictures < FIRST_PICTURES || this.audio.muted || this.opts.headless) return;
    if (this.opts.target === 'swipeandplay' && savesData()) return;
    const now = this.stopped ? null : this.current;
    if (now && !this.decoded.has(now.id)) { void this.bring(now, true); return; }
    if ((now && !this.voice) || this.coming.size) return;
    this.named ??= songsNamedIn(this.project).flatMap((id) => songById(id) ?? []).slice(0, AHEAD + 1);
    for (const song of this.named) {
      const decode = this.decoded.size < DECODED && !this.decoded.has(song.id);
      if (this.failed.has(song.id) || (this.files.has(song.id) && !decode)) continue;
      void this.bring(song, decode);
      return;
    }
  }

  /**
   * Where a song is read from: the file on the game site in a feed and in the studio's play test, or what a downloaded
   * file carries inside. A download without it stays silent and never asks the network; a feed build cannot bring its own.
   */
  private address(song: Song): string | null {
    const { target, studio, songs } = this.opts;
    if (target === 'swipeandplay' || (studio && !songs)) return songPath(song);
    const inside = songs && Object.hasOwn(songs, song.id) ? songs[song.id] : '';
    return typeof inside === 'string' && inside.startsWith('data:') ? inside : null;
  }

  private async bring(song: Song, decode: boolean): Promise<void> {
    const { id } = song;
    if (this.coming.has(id) || this.failed.has(id)) return;
    this.coming.add(id);
    try {
      const url = this.address(song), sound = this.audio.output();
      if (!url || !sound) throw new Error('No song here');
      const bytes = this.files.get(id) ?? await read(url);
      if (this.gone) return;
      this.files.set(id, bytes);
      if (!decode) return;
      const loaded = await decodeSong(sound.ctx, bytes, song);
      // A preview keeps nothing decoded, so it has nothing to play.
      if (!this.gone && this.mode === 'play') this.keep(id, loaded);
    } catch {
      // A page in place of the file is no song either: the next run asks again.
      this.files.delete(id);
      this.failed.add(id);
    } finally { this.coming.delete(id); }
  }

  private keep(id: string, loaded: LoadedSong) {
    this.decoded.set(id, loaded);
    for (const old of [...this.decoded.keys()]) if (this.decoded.size > DECODED && old !== id && old !== this.current?.id) this.decoded.delete(old);
  }
}
