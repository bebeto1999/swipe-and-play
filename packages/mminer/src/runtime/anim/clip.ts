/**
 * Character animation clips as data. A clip is a short list of key poses (plus optional looping
 * waves) over named body channels; the character rig turns channels into joint rotations. Clips are
 * engine-independent so the library (src/runtime/anim/library*.ts) and its tests need no PlayCanvas.
 *
 * Channel conventions (degrees unless noted; 0 = the rest pose: standing tall, arms down):
 *   hipsY       body height offset in metres for a 1.75 m person (scaled to the character); + = up
 *   hipsX       sideways shift in metres; + = to the character's left
 *   hipsPitch   whole body tilt forward (+) / back (-) at the hips (dives, bows from the legs)
 *   hipsTurn    whole body turn left (+) / right (-) around the vertical axis
 *   hipsRoll    whole body roll, + = lean to its left
 *   torsoPitch  upper body bend forward (+) / back (-)
 *   torsoTurn   upper body twist, + = chest turns left
 *   torsoRoll   upper body side bend, + = bends to its left
 *   headPitch   nod down (+) / look up (-)
 *   headTurn    look left (+) / right (-)
 *   headRoll    tilt head to its left (+)
 *   armL / armR         arm swing at the shoulder: -180 = straight up, -90 = straight forward, 0 = down, + = behind
 *   armOutL / armOutR   arm raised out to the side: 0 = down, 90 = horizontal (T-pose), 180 = up the side
 *   armTwistL / armTwistR  upper-arm twist (rarely needed), + = thumbs out
 *   elbowL / elbowR     elbow bend, 0 = straight, 150 = fully bent (always >= 0)
 *   legL / legR         thigh swing at the hip: -90 = thigh forward horizontal (sitting / knee up), + = leg back
 *   legOutL / legOutR   leg spread out to the side, 0..60
 *   kneeL / kneeR       knee bend, 0 = straight, 150 = fully bent (always >= 0)
 *   footL / footR       ankle, + = toes up
 *   prop        roll of the held prop (racket, sword, bat) in degrees
 */

export const CHANNELS = [
  'hipsY', 'hipsX', 'hipsPitch', 'hipsTurn', 'hipsRoll',
  'torsoPitch', 'torsoTurn', 'torsoRoll',
  'headPitch', 'headTurn', 'headRoll',
  'armL', 'armR', 'armOutL', 'armOutR', 'armTwistL', 'armTwistR', 'elbowL', 'elbowR',
  'legL', 'legR', 'legOutL', 'legOutR', 'kneeL', 'kneeR', 'footL', 'footR',
  'prop',
] as const;
export type Channel = typeof CHANNELS[number];
export type Pose = Partial<Record<Channel, number>>;

/** Sensible limits per channel; the library test keeps every clip inside them. */
export const CHANNEL_RANGE: Record<Channel, [number, number]> = {
  hipsY: [-1.0, 1.2], hipsX: [-0.6, 0.6], hipsPitch: [-90, 100], hipsTurn: [-360, 360], hipsRoll: [-90, 90],
  torsoPitch: [-60, 100], torsoTurn: [-80, 80], torsoRoll: [-50, 50],
  headPitch: [-60, 60], headTurn: [-80, 80], headRoll: [-40, 40],
  armL: [-200, 80], armR: [-200, 80], armOutL: [-20, 190], armOutR: [-20, 190], armTwistL: [-90, 90], armTwistR: [-90, 90],
  elbowL: [0, 155], elbowR: [0, 155],
  legL: [-130, 70], legR: [-130, 70], legOutL: [-10, 70], legOutR: [-10, 70], kneeL: [0, 155], kneeR: [0, 155],
  footL: [-50, 50], footR: [-50, 50],
  prop: [-180, 180],
};

export type Ease = 'linear' | 'in' | 'out' | 'inOut' | 'step' | 'back' | 'bounce';

export interface AnimKey {
  /** Time as a fraction of the clip (0..1). */
  t: number;
  pose: Pose;
  /** Easing INTO this key from the previous one (default inOut). */
  ease?: Ease;
}

/** A looping sine added on top of the keys (breathing, bobbing, swaying, dance grooves). */
export interface AnimWave {
  ch: Channel;
  /** Amplitude in the channel's unit. */
  amp: number;
  /** Cycles per clip (whole numbers keep loops seamless). */
  cycles: number;
  /** Phase in turns (0..1). */
  phase?: number;
  /** Only the positive half of the sine (steps, bounces): true. */
  abs?: boolean;
}

export type AnimCategory =
  | 'Idle' | 'Walk' | 'Run' | 'Jump & fall' | 'Moves' | 'Emotes' | 'Dance' | 'Sports' | 'Fight'
  | 'Work & tools' | 'Everyday' | 'Music' | 'Magic' | 'Sit & lie' | 'Reactions' | 'Swim & fly' | 'Vehicles' | 'Poses';

export interface AnimClip {
  /** kebab-case, unique, e.g. "walk-happy". */
  id: string;
  /** Plain name for the studio, e.g. "Happy walk". */
  name: string;
  category: AnimCategory;
  /** One plain sentence: what it looks like / when to use it. */
  about: string;
  tags: string[];
  /** Seconds for one cycle (loop) or the whole move (one-shot). */
  duration: number;
  loop: boolean;
  /** Key poses; at least one. Missing channels stay at 0 (rest). For loops, the last key should match the first. */
  keys: AnimKey[];
  waves?: AnimWave[];
  /** Locomotion clips: the ground speed (m/s) the steps are made for; the player scales playback to the real speed. */
  speed?: number;
  /** Which held prop the clip expects, if any (shows a hint; the clip still plays without it). */
  prop?: 'racket' | 'bat' | 'sword' | 'none';
  /** Base clip this one is a variant of (for grouping in the picker). */
  variantOf?: string;
}

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

export function ease(kind: Ease | undefined, t: number): number {
  t = clamp01(t);
  switch (kind ?? 'inOut') {
    case 'linear': return t;
    case 'in': return t * t;
    case 'out': return 1 - (1 - t) * (1 - t);
    case 'step': return t < 1 ? 0 : 1;
    case 'back': { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
    case 'bounce': {
      const n = 7.5625, d = 2.75;
      if (t < 1 / d) return n * t * t;
      if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
      if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
      return n * (t -= 2.625 / d) * t + 0.984375;
    }
    default: return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
}

/**
 * The clip's pose at a time in seconds (loops wrap; one-shots hold their last key).
 * Channels a clip never mentions are left out of the result (so a layered clip only moves what it owns).
 */
export function samplePose(clip: AnimClip, seconds: number): Pose {
  const d = Math.max(0.01, clip.duration);
  const u = clip.loop ? ((seconds / d) % 1 + 1) % 1 : clamp01(seconds / d);
  const keys = clip.keys;
  const out: Pose = {};
  if (keys.length) {
    let i = 0;
    while (i < keys.length - 1 && keys[i + 1].t <= u) i++;
    const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
    const span = b.t - a.t;
    const k = b === a || span <= 0 ? 0 : ease(b.ease, (u - a.t) / span);
    const chans = new Set<Channel>([...Object.keys(a.pose), ...Object.keys(b.pose)] as Channel[]);
    for (const ch of chans) {
      const va = a.pose[ch] ?? 0, vb = b.pose[ch] ?? 0;
      out[ch] = va + (vb - va) * k;
    }
    // Before the first key (t > 0), hold the first key.
    if (u < keys[0].t) for (const ch of Object.keys(keys[0].pose) as Channel[]) out[ch] = keys[0].pose[ch]!;
  }
  for (const w of clip.waves ?? []) {
    const s = Math.sin(2 * Math.PI * (u * w.cycles + (w.phase ?? 0)));
    out[w.ch] = (out[w.ch] ?? 0) + w.amp * (w.abs ? Math.abs(s) : s);
  }
  return out;
}

/** Blends two poses: k = 0 → a, 1 → b. Channels missing from one side count as 0 (rest). */
export function blendPose(a: Pose, b: Pose, k: number): Pose {
  const out: Pose = {};
  const chans = new Set<Channel>([...Object.keys(a), ...Object.keys(b)] as Channel[]);
  for (const ch of chans) out[ch] = (a[ch] ?? 0) + ((b[ch] ?? 0) - (a[ch] ?? 0)) * k;
  return out;
}

/** Mirrors a pose left↔right (a wave with the right hand becomes a wave with the left). */
export function mirrorPose(p: Pose): Pose {
  const out: Pose = {};
  for (const [ch, v] of Object.entries(p) as Array<[Channel, number]>) {
    const m = ch.endsWith('L') && ch !== 'hipsRoll' ? (ch.slice(0, -1) + 'R') : ch.endsWith('R') ? (ch.slice(0, -1) + 'L') : ch;
    const flip = ch === 'hipsX' || ch === 'hipsTurn' || ch === 'hipsRoll' || ch === 'torsoTurn' || ch === 'torsoRoll' || ch === 'headTurn' || ch === 'headRoll';
    out[m as Channel] = flip ? -v : v;
  }
  return out;
}
