/**
 * The clip player behind every character rig: crossfades between clips, an upper-body layer
 * (wave while walking), playback speed, one-shots that return to the loop, and a locomotion state
 * that blends idle / walk / run from the real ground speed (steps matched to the clip's `speed`)
 * with rise / fall poses in the air. Pure data in, channel pose out (no PlayCanvas), so the same
 * player drives the procedural characters and rigged glTF models.
 */
import { CHANNELS, samplePose, type AnimClip, type Channel, type Pose } from './clip';

export type Layer = 'base' | 'upper';
export interface PlayOptions {
  /** Repeat (default: the clip's own setting). */
  loop?: boolean;
  /** Playback speed, 1 = as made. */
  speed?: number;
  /** Crossfade seconds (default 0.2). */
  fade?: number;
  /** 'upper' plays over the current base clip, moving only the torso, head, arms and prop it uses. */
  layer?: Layer;
}

/** Channels that move together (a layered clip takes a whole group or none of it). */
export const GROUPS = {
  hips: ['hipsY', 'hipsX', 'hipsPitch', 'hipsTurn', 'hipsRoll'],
  torso: ['torsoPitch', 'torsoTurn', 'torsoRoll'],
  head: ['headPitch', 'headTurn', 'headRoll'],
  armL: ['armL', 'armOutL', 'armTwistL', 'elbowL'],
  armR: ['armR', 'armOutR', 'armTwistR', 'elbowR'],
  legL: ['legL', 'legOutL', 'kneeL', 'footL'],
  legR: ['legR', 'legOutR', 'kneeR', 'footR'],
  prop: ['prop'],
} as const satisfies Record<string, readonly Channel[]>;
export type Group = keyof typeof GROUPS;
export const GROUP_NAMES = Object.keys(GROUPS) as Group[];
export const UPPER_GROUPS: readonly Group[] = ['torso', 'head', 'armL', 'armR', 'prop'];
export const CHANNEL_GROUP = Object.fromEntries(GROUP_NAMES.flatMap((g) => GROUPS[g].map((c) => [c, g]))) as Record<Channel, Group>;

const groupCache = new WeakMap<AnimClip, Set<Group>>();
/** The channel groups a clip moves. */
export function clipGroups(clip: AnimClip): Set<Group> {
  let s = groupCache.get(clip);
  if (!s) {
    s = new Set<Group>();
    for (const k of clip.keys) for (const ch of Object.keys(k.pose) as Channel[]) if (CHANNEL_GROUP[ch]) s.add(CHANNEL_GROUP[ch]);
    for (const w of clip.waves ?? []) if (CHANNEL_GROUP[w.ch]) s.add(CHANNEL_GROUP[w.ch]);
    groupCache.set(clip, s);
  }
  return s;
}

export interface LocoClips { idle: AnimClip; walk: AnimClip; run: AnimClip; rise: AnimClip; fall: AnimClip }

export interface AnimOutput {
  /** The blended clip pose (rest = 0 for channels no clip moves). */
  pose: Pose;
  /** Offsets the Animator adds on top (lean into turns, landing squash). */
  add: Pose;
  /** Per group, how much the rig's own (glTF) animation shows instead of `pose` (0 = none). */
  ext: Record<Group, number>;
}

interface ClipSrc { kind: 'clip'; clip: AnimClip; name: string; time: number; speed: number; loop: boolean; w: number; target: number; fade: number; done: boolean; auto: boolean }
interface LocoSrc { kind: 'loco'; w: number; target: number; fade: number }
interface ExtSrc { kind: 'ext'; name: string; w: number; target: number; fade: number }
type Src = ClipSrc | LocoSrc | ExtSrc;
type LoopDesc = { kind: 'loco' } | { kind: 'clip'; clip: AnimClip; name: string; speed: number } | { kind: 'ext'; name: string; speed: number };

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / Math.max(1e-6, b - a)); return t * t * (3 - 2 * t); };
const approach = (v: number, to: number, dt: number, secs: number) => (secs <= 0 ? to : v < to ? Math.min(to, v + dt / secs) : Math.max(to, v - dt / secs));
const LOCO_NAMES = new Set(['idle', 'walk', 'run']);

export class AnimPlayer {
  /** Crossfade seconds when play() does not say. */
  fadeDefault = 0.2;
  /** True when the rig's own glTF idle / walk / run play instead of the loco clips (the ext weight says how much). */
  externalLoco = false;
  /** The rig has its own idle / walk / run (a glTF with those clips); the Animator turns externalLoco on for the normal style. */
  ownLoco = false;
  /** Which locomotion style is set (the Animator's cache key). */
  styleKey = '';
  /** Set by the Animator each frame: in the air going up / coming down, or on the ground. */
  air: 'rise' | 'fall' | null = null;
  /** Set by the Animator each frame: offsets added after blending. */
  additive: Pose = {};
  /** A clip finished (one-shot ended, or was replaced by another play). */
  onEnd?: (name: string) => void;
  /** The rig should show its own glTF clip again (after a library one-shot over it). */
  onExternal?: (name: string, fade: number, speed: number) => void;

  private base: Src[] = [];
  private upper: ClipSrc[] = [];
  private loop: LoopDesc = { kind: 'loco' };
  private pref: 'idle' | 'walk' | 'run' = 'idle';
  private speedNow = 0;
  private phase = 0;
  private idleTime = 0;
  private airTime = 0;
  private kMove = 0;
  private kRun = 0;
  private airW = 0;
  private fallK = 0;
  private locoSpeed = 1;

  constructor(private resolve: (name: string) => AnimClip | null, public loco: LocoClips) {
    this.base.push({ kind: 'loco', w: 1, target: 1, fade: 0 });
  }

  /** What plays now: a clip id / glTF clip name, or for locomotion idle / walk / run / jump / fall. */
  get current(): string {
    const top = this.top();
    if (!top) return 'idle';
    if (top.kind !== 'loco') return top.name;
    if (this.air && this.airW > 0.5) return this.air === 'rise' ? 'jump' : 'fall';
    return this.locoRole();
  }

  /** The locomotion role the speed asks for. */
  locoRole(): 'idle' | 'walk' | 'run' {
    if (this.pref !== 'idle') return this.pref;
    if (this.speedNow <= 0.05) return 'idle';
    return this.runTarget() > 0.5 ? 'run' : 'walk';
  }

  /** True while locomotion (idle / walk / run, auto air poses) is the active base state. */
  get inLocomotion(): boolean { return this.top()?.kind === 'loco'; }
  /** True while a one-shot plays on the base layer. */
  get busy(): boolean { const t = this.top(); return !!t && t.kind === 'clip' && !t.loop && !t.done; }
  /** The clip playing on the upper layer, if any. */
  get layerClip(): string { const t = this.upper.find((u) => u.target > 0); return t ? t.name : ''; }

  setLoco(loco: LocoClips) { this.loco = loco; }

  /** Plays a clip by id or name. Returns false when nothing by that name exists. */
  play(name: string, opts: PlayOptions & { auto?: boolean } = {}): boolean {
    const fade = Math.max(0, opts.fade ?? this.fadeDefault);
    const speed = opts.speed !== undefined && Number.isFinite(opts.speed) && opts.speed > 0 ? opts.speed : 1;
    const key = String(name ?? '').trim();
    if (opts.layer === 'upper') {
      const clip = this.resolve(key);
      if (!clip) return false;
      const groups = clipGroups(clip);
      if (UPPER_GROUPS.some((g) => groups.has(g))) {
        for (const u of this.upper) if (u.target > 0) { u.target = 0; u.fade = fade; }
        this.upper.push({ kind: 'clip', clip, name: key, time: 0, speed, loop: opts.loop ?? clip.loop, w: fade > 0 ? 0 : 1, target: 1, fade, done: false, auto: false });
        return true;
      }
      // Nothing above the waist: play it as a whole-body clip.
    }
    const top = this.top();
    if (LOCO_NAMES.has(key.toLowerCase()) && (opts.layer !== 'upper')) {
      this.pref = key.toLowerCase() as 'idle' | 'walk' | 'run';
      this.locoSpeed = speed;
      this.endReplaced(top, true);
      this.loop = { kind: 'loco' };
      if (top?.kind !== 'loco') this.push({ kind: 'loco', w: 0, target: 1, fade }, fade);
      return true;
    }
    const clip = this.resolve(key);
    if (!clip) return false;
    const loop = opts.loop ?? clip.loop;
    if (loop) {
      if (top?.kind === 'clip' && top.clip === clip && top.loop) { top.speed = speed; return true; }
      this.endReplaced(top, true);
      this.loop = { kind: 'clip', clip, name: key, speed };
    } else {
      this.endReplaced(top, false);
    }
    this.push({ kind: 'clip', clip, name: key, time: 0, speed, loop, w: 0, target: 1, fade, done: false, auto: !!opts.auto }, fade);
    return true;
  }

  /** Shows the rig's own glTF clip (the rig drives it; the player only fades its weight). */
  playExternal(name: string, opts: PlayOptions = {}) {
    const fade = Math.max(0, opts.fade ?? this.fadeDefault);
    const top = this.top();
    if (top?.kind === 'ext' && top.name === name) return;
    this.endReplaced(top, true);
    this.loop = { kind: 'ext', name, speed: opts.speed ?? 1 };
    this.push({ kind: 'ext', name, w: 0, target: 1, fade }, fade);
  }

  /** Fades the upper layer out. */
  stopLayer(fade = this.fadeDefault) { for (const u of this.upper) { u.target = 0; u.fade = fade; } }

  /** Advances time; moveSpeed (m/s on the ground) drives the locomotion blend. */
  update(dt: number, moveSpeed: number): AnimOutput {
    dt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    this.speedNow = Number.isFinite(moveSpeed) && moveSpeed > 0 ? moveSpeed : 0;
    const top = this.top();
    // Idle fidgets give way as soon as the character moves or leaves the ground.
    if (top?.kind === 'clip' && top.auto && !top.done && (this.speedNow > 0.4 || this.air)) { top.done = true; this.returnToLoop(0.25); }
    this.advanceLoco(dt);
    for (const s of [...this.base]) {
      s.w = approach(s.w, s.target, dt, s.fade);
      if (s.kind !== 'clip') continue;
      s.time += dt * s.speed;
      if (!s.loop && !s.done && s === this.top()) {
        const lead = Math.min(this.fadeDefault, s.clip.duration * 0.25) * s.speed;
        if (s.time >= s.clip.duration - lead) {
          s.done = true;
          this.returnToLoop(Math.min(this.fadeDefault, s.clip.duration * 0.25));
          this.onEnd?.(s.name);
        }
      }
    }
    this.base = this.base.filter((s, i) => s.w > 1e-4 || s.target > 0 || i === this.base.length - 1);
    for (const u of this.upper) {
      u.w = approach(u.w, u.target, dt, u.fade);
      u.time += dt * u.speed;
      if (!u.loop && !u.done && u.time >= u.clip.duration - Math.min(this.fadeDefault, u.clip.duration * 0.25) * u.speed) {
        u.done = true; u.target = 0; u.fade = Math.min(this.fadeDefault, u.clip.duration * 0.25);
        this.onEnd?.(u.name);
      }
    }
    this.upper = this.upper.filter((u) => u.w > 1e-4 || u.target > 0);
    return this.evaluate();
  }

  // ---------------------------------------------------------------------------------------------

  private top(): Src | undefined { return this.base[this.base.length - 1]; }

  private push(src: Src, fade: number) {
    for (const s of this.base) { s.target = 0; s.fade = fade; }
    src.target = 1; src.fade = fade;
    if (fade <= 0) { src.w = 1; this.base = []; }
    this.base.push(src);
  }

  private endReplaced(top: Src | undefined, byLoop: boolean) {
    if (!top || top.kind === 'loco') return;
    if (top.kind === 'clip') {
      if (!top.loop && !top.done) { top.done = true; this.onEnd?.(top.name); }
      else if (top.loop && byLoop) this.onEnd?.(top.name);
    } else if (byLoop) this.onEnd?.(top.name);
  }

  private returnToLoop(fade: number) {
    const l = this.loop;
    if (l.kind === 'loco') this.push({ kind: 'loco', w: 0, target: 1, fade }, fade);
    else if (l.kind === 'clip') this.push({ kind: 'clip', clip: l.clip, name: l.name, time: 0, speed: l.speed, loop: true, w: 0, target: 1, fade, done: false, auto: false }, fade);
    else { this.push({ kind: 'ext', name: l.name, w: 0, target: 1, fade }, fade); this.onExternal?.(l.name, fade, l.speed); }
  }

  private runTarget(): number {
    const W = Math.max(0.2, this.loco.walk.speed ?? 1.4);
    const R = Math.max(W * 1.3, this.loco.run.speed ?? W * 3);
    return smooth(W * 1.25, R * 0.8, this.speedNow);
  }

  private advanceLoco(dt: number) {
    const L = this.loco;
    const s = this.speedNow;
    const W = Math.max(0.2, L.walk.speed ?? 1.4);
    const R = Math.max(W * 1.3, L.run.speed ?? W * 3);
    let moveT = smooth(0.05, W * 0.6, s);
    let runT = this.runTarget();
    if (this.pref === 'walk') moveT = 1;
    if (this.pref === 'run') { moveT = 1; runT = Math.max(runT, 0.85); }
    this.kMove = approach(this.kMove, moveT, dt, 0.15);
    this.kRun = approach(this.kRun, runT, dt, 0.22);
    this.airW = approach(this.airW, this.air ? 1 : 0, dt, this.air ? 0.12 : 0.1);
    this.fallK = approach(this.fallK, this.air === 'fall' ? 1 : 0, dt, 0.3);
    const moving = s > 0.05;
    const fw = (moving ? Math.min(2.5, Math.max(0.5, s / W)) : this.locoSpeed) / Math.max(0.05, L.walk.duration);
    const fr = (moving ? Math.min(2.5, Math.max(0.5, s / R)) : this.locoSpeed) / Math.max(0.05, L.run.duration);
    this.phase = (this.phase + (fw + (fr - fw) * this.kRun) * dt) % 1;
    this.idleTime += dt;
    this.airTime = this.air ? this.airTime + dt : 0;
  }

  private locoPose(): { pose: Pose; ext: number } {
    const L = this.loco;
    let pose: Pose = {};
    let ext = 0;
    if (this.externalLoco) ext = 1;
    else {
      const idle = this.kMove < 0.999 ? sampleLoop(L.idle, this.idleTime) : {};
      if (this.kMove > 0.001) {
        const walk = this.kRun < 0.999 ? sampleLoop(L.walk, this.phase * L.walk.duration) : {};
        const run = this.kRun > 0.001 ? sampleLoop(L.run, this.phase * L.run.duration) : {};
        const move = mix(walk, run, this.kRun);
        pose = mix(idle, move, this.kMove);
      } else pose = idle;
    }
    if (this.airW > 0.001) {
      const rise = this.fallK < 0.999 ? sampleLoop(L.rise, this.airTime) : {};
      const fall = this.fallK > 0.001 ? sampleLoop(L.fall, this.airTime) : {};
      pose = mix(pose, mix(rise, fall, this.fallK), this.airW);
      ext *= 1 - this.airW;
    }
    return { pose, ext };
  }

  private evaluate(): AnimOutput {
    const acc: Pose = {};
    let libW = 0, extW = 0;
    for (const s of this.base) {
      if (s.w <= 0) continue;
      if (s.kind === 'ext') { extW += s.w; continue; }
      if (s.kind === 'loco') {
        const lp = this.locoPose();
        const w = s.w * (1 - lp.ext);
        extW += s.w * lp.ext;
        if (w > 0) { addScaled(acc, lp.pose, w); libW += w; }
        continue;
      }
      addScaled(acc, sampleSrc(s), s.w);
      libW += s.w;
    }
    const pose: Pose = {};
    if (libW > 0) for (const ch of Object.keys(acc) as Channel[]) pose[ch] = acc[ch]! / libW;
    const baseExt = libW + extW > 0 ? extW / (libW + extW) : 0;
    const ext = Object.fromEntries(GROUP_NAMES.map((g) => [g, baseExt])) as Record<Group, number>;
    if (this.upper.length) {
      for (const g of UPPER_GROUPS) {
        let wsum = 0;
        const lay: Pose = {};
        for (const u of this.upper) {
          if (u.w <= 0 || !clipGroups(u.clip).has(g)) continue;
          const p = sampleSrc(u);
          for (const ch of GROUPS[g]) lay[ch] = (lay[ch] ?? 0) + (p[ch] ?? 0) * u.w;
          wsum += u.w;
        }
        if (wsum <= 0) continue;
        const W = Math.min(1, wsum);
        for (const ch of GROUPS[g]) {
          const lv = lay[ch]! / wsum;
          const bv = pose[ch] ?? 0;
          const v = bv + (lv - bv) * W;
          if (v !== 0 || pose[ch] !== undefined) pose[ch] = v;
        }
        ext[g] *= 1 - W;
      }
    }
    return { pose, add: this.additive, ext };
  }
}

function sampleLoop(clip: AnimClip, t: number): Pose {
  const d = Math.max(0.01, clip.duration);
  return samplePose(clip, ((t % d) + d) % d);
}

function sampleSrc(s: ClipSrc): Pose {
  const d = Math.max(0.01, s.clip.duration);
  if (s.loop) return samplePose(s.clip, ((s.time % d) + d) % d);
  // Played once: hold the end (a looping clip played once must not wrap back to its start).
  return samplePose(s.clip, Math.min(s.time, s.clip.loop ? d * 0.9999 : d));
}

function addScaled(acc: Pose, p: Pose, w: number) {
  for (const ch of Object.keys(p) as Channel[]) { const v = p[ch]!; if (Number.isFinite(v)) acc[ch] = (acc[ch] ?? 0) + v * w; }
}

/** a → b by k; channels missing on one side count as rest (0). */
function mix(a: Pose, b: Pose, k: number): Pose {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const out: Pose = {};
  for (const ch of Object.keys(a) as Channel[]) out[ch] = a[ch]! * (1 - k);
  for (const ch of Object.keys(b) as Channel[]) out[ch] = (out[ch] ?? 0) + b[ch]! * k;
  return out;
}

/** The final channel values a rig applies: pose + additive offsets. */
export function finalPose(out: AnimOutput): Pose {
  const p: Pose = { ...out.pose };
  for (const ch of Object.keys(out.add) as Channel[]) { const v = out.add[ch]!; if (Number.isFinite(v)) p[ch] = (p[ch] ?? 0) + v; }
  return p;
}

export { CHANNELS };
