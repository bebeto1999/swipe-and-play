/**
 * Small helpers for writing animation clips as data (used by src/runtime/anim/library-*.ts).
 * Nothing here runs at play time except building the clip objects once.
 */
import { mirrorPose, type AnimCategory, type AnimClip, type AnimKey, type AnimWave, type Channel, type Ease, type Pose } from './clip';

/** [time 0..1, pose, ease into this key] — or 'rest' to return every channel used so far to 0. */
export type KeyDef = [number, Pose | 'rest' | { rest: Pose }, Ease?];

const isRestWith = (d: unknown): d is { rest: Pose } => typeof d === 'object' && d !== null && 'rest' in d;

/** Ends a full-turn spin: hold the turned pose, then snap hipsTurn 360 → 0 (same facing) on the last key. */
export function spinEnd(turn = 360): KeyDef[] {
  return [[0.985, { rest: { hipsTurn: turn } }], [1, { hipsTurn: 0 }, 'step']];
}

export interface Extra {
  waves?: AnimWave[];
  speed?: number;
  prop?: AnimClip['prop'];
  variantOf?: string;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const r1 = (v: number) => Math.round(v * 10) / 10;

function roundPose(p: Pose): Pose {
  const out: Pose = {};
  for (const [ch, v] of Object.entries(p) as Array<[Channel, number]>) {
    out[ch] = ch === 'hipsY' || ch === 'hipsX' ? r2(v) : r1(v);
  }
  return out;
}

/** Absolute keys: every key lists the channels it holds (missing ones count as rest). */
export function K(...defs: KeyDef[]): AnimKey[] {
  return defs.map(([t, pose, ease]) => {
    const p = pose === 'rest' ? {} : isRestWith(pose) ? pose.rest : pose;
    return ease ? { t, pose: p, ease } : { t, pose: p };
  });
}

/** Cumulative keys: each key starts from the previous key's pose and changes only what it lists. */
export function seq(...defs: KeyDef[]): AnimKey[] {
  let cur: Pose = {};
  const used = new Set<Channel>();
  return defs.map(([t, d, ease]) => {
    if (d === 'rest' || isRestWith(d)) {
      cur = {};
      for (const ch of used) cur[ch] = 0;
      if (isRestWith(d)) {
        cur = { ...cur, ...d.rest };
        for (const ch of Object.keys(d.rest) as Channel[]) used.add(ch);
      }
    } else {
      cur = { ...cur, ...d };
      for (const ch of Object.keys(d) as Channel[]) used.add(ch);
    }
    const pose = { ...cur };
    return ease ? { t, pose, ease } : { t, pose };
  });
}

/** A loop through evenly spaced poses, closed back to the first. */
export function cycle(poses: Pose[], ease?: Ease): AnimKey[] {
  const n = poses.length;
  const out: AnimKey[] = poses.map((pose, i) => (ease ? { t: i / n, pose, ease } : { t: i / n, pose }));
  out.push(ease ? { t: 1, pose: poses[0], ease } : { t: 1, pose: poses[0] });
  return out;
}

/** A looping sine on one channel. */
export const wv = (ch: Channel, amp: number, cycles = 1, phase = 0, abs = false): AnimWave =>
  ({ ch, amp, cycles, ...(phase ? { phase } : {}), ...(abs ? { abs } : {}) });

/** Quiet breathing on top of any held pose (cycles per clip). */
export function breath(cycles: number, size = 1): AnimWave[] {
  return [
    wv('torsoPitch', -1.2 * size, cycles),
    wv('armOutL', 1.2 * size, cycles), wv('armOutR', 1.2 * size, cycles),
    wv('headPitch', 0.8 * size, cycles, 0.1),
  ];
}

/** Makes a clip from parts, closing loops and filling the 0 and 1 keys. */
export function makeClip(category: AnimCategory, id: string, name: string, about: string, tags: string[],
  duration: number, loop: boolean, keys: AnimKey[], extra: Extra = {}): AnimClip {
  const ks = [...keys].sort((a, b) => a.t - b.t).map((k) => ({ ...k, pose: roundPose(k.pose) }));
  if (!ks.length) ks.push({ t: 0, pose: {} });
  if (ks[0].t > 0) ks.unshift({ t: 0, pose: { ...ks[0].pose } });
  const last = ks[ks.length - 1];
  if (last.t < 1) ks.push({ t: 1, pose: loop ? { ...ks[0].pose } : { ...last.pose } });
  const clip: AnimClip = { id, name, category, about, tags, duration, loop, keys: ks };
  if (extra.waves?.length) clip.waves = extra.waves;
  if (extra.speed !== undefined) clip.speed = extra.speed;
  if (extra.prop) clip.prop = extra.prop;
  if (extra.variantOf) clip.variantOf = extra.variantOf;
  return clip;
}

export type ClipMaker = (id: string, name: string, about: string, tags: string[], duration: number, loop: boolean,
  keys: AnimKey[], extra?: Extra) => AnimClip;

/** A clip maker for one category that also collects the clips into `into`. */
export function maker(category: AnimCategory, into: AnimClip[]): ClipMaker {
  return (id, name, about, tags, duration, loop, keys, extra) => {
    const c = makeClip(category, id, name, about, tags, duration, loop, keys, extra);
    into.push(c);
    return c;
  };
}

function mirrorWave(w: AnimWave): AnimWave {
  const [[ch, amp]] = Object.entries(mirrorPose({ [w.ch]: w.amp } as Pose)) as Array<[Channel, number]>;
  return { ...w, ch, amp };
}

/** The left/right mirror of a clip under a new id and name. */
export function mirrorClip(c: AnimClip, id: string, name: string, about: string, tags = c.tags): AnimClip {
  return {
    ...c, id, name, about, tags,
    keys: c.keys.map((k) => ({ ...k, pose: mirrorPose(k.pose) })),
    ...(c.waves ? { waves: c.waves.map(mirrorWave) } : {}),
    variantOf: c.variantOf ?? c.id,
  };
}

/** Mirrors and collects. */
export function mirrored(into: AnimClip[], c: AnimClip, id: string, name: string, about: string, tags?: string[]): AnimClip {
  const m = mirrorClip(c, id, name, about, tags);
  into.push(m);
  return m;
}

export const mirror = mirrorPose;

// ---------------------------------------------------------------------------------------------
// Pose pieces. Spread them: { ...squat(60), ...armsUp }.
// ---------------------------------------------------------------------------------------------

const rad = (d: number) => (d * Math.PI) / 180;
const LEG = 0.45; // thigh and shin length for the 1.75 m reference

/** Both knees bent by k with feet under the body (thighs forward, torso leaning to balance). */
export function squat(k: number, lean = 0.3): Pose {
  const a = k * 0.55;
  const drop = 2 * LEG - LEG * (Math.cos(rad(a)) + Math.cos(rad(k - a)));
  return {
    hipsY: r2(-drop), legL: r1(-a), legR: r1(-a), kneeL: k, kneeR: k,
    footL: r1(Math.min(45, k - a)), footR: r1(Math.min(45, k - a)), torsoPitch: r1(k * lean),
  };
}

/** Knees softly bent (ready / athletic stance), feet a little apart. */
export function ready(k = 25): Pose {
  return { ...squat(k), legOutL: 8, legOutR: 8 };
}

/** Feet apart stance with straight legs. */
export const wide: Pose = { legOutL: 14, legOutR: 14, hipsY: -0.02 };

/** Relaxed arms hanging a little away from the body. */
export const relax: Pose = { armOutL: 6, armOutR: 6, elbowL: 10, elbowR: 10 };

// Hand placements below were solved numerically against the stick-figure skeleton in
// scripts/anim-preview.ts (shoulders 0.36 m apart, upper arm 0.30 m, forearm 0.28 m).

/** Hands on hips. */
export const handsOnHips: Pose = { armOutL: 36, armOutR: 36, armL: 15, armR: 15, elbowL: 81, elbowR: 81, armTwistL: -70, armTwistR: -70 };

/** Arms folded across the chest (each hand by the other elbow). */
export const armsCrossed: Pose = { armL: -26, armR: -26, armOutL: -15, armOutR: -15, elbowL: 71, elbowR: 71, armTwistL: -75, armTwistR: -75 };

/** Right hand at the mouth (drink, yawn, shush, eat). */
export const handMouthR: Pose = { armR: -56, armOutR: -17, armTwistR: -36, elbowR: 133 };
/** Right hand under the chin (think). */
export const handChinR: Pose = { armR: -60, armOutR: -2, armTwistR: -59, elbowR: 133 };
/** Both hands over the eyes (cry, peekaboo). */
export const handsEyes: Pose = { armL: -75, armR: -75, armOutL: -17, armOutR: -17, armTwistL: -28, armTwistR: -28, elbowL: 125, elbowR: 125 };
/** Both hands on top of the head (oh no, cover head). */
export const handsHead: Pose = { armL: -155, armR: -155, armOutL: 60, armOutR: 60, armTwistL: -64, armTwistR: -64, elbowL: 132, elbowR: 132 };
/** Both hands at the temples. */
export const handsTemples: Pose = { armL: -152, armR: -152, armOutL: 55, armOutR: 55, armTwistL: -62, armTwistR: -62, elbowL: 144, elbowR: 144 };
/** Right hand on the heart. */
export const handHeartR: Pose = { armR: 7, armOutR: -20, armTwistR: -55, elbowR: 117 };
/** Right hand flat at the brow (salute). */
export const handBrowR: Pose = { armR: -125, armOutR: 35, armTwistR: -73, elbowR: 124 };
/** Right hand at the ear (phone). */
export const handEarR: Pose = { armR: -145, armOutR: 35, armTwistR: -61, elbowR: 150 };
/** Palms together in front of the chest. */
export const palmsTogether: Pose = { armL: -7, armR: -7, armOutL: -17, armOutR: -17, armTwistL: -31, armTwistR: -31, elbowL: 120, elbowR: 120 };
/** Both hands holding something small at chest height (phone, book). */
export const holdChest: Pose = { armL: -14, armR: -14, armOutL: 5, armOutR: 5, armTwistL: -22, armTwistR: -22, elbowL: 105, elbowR: 105 };
/** Hands in the front pockets. */
export const handsPockets: Pose = { armL: 17, armR: 17, armOutL: 16, armOutR: 16, armTwistL: -35, armTwistR: -35, elbowL: 60, elbowR: 60 };

/** Hands clasped behind the back. */
export const handsBehind: Pose = { armL: 25, armR: 25, armOutL: 8, armOutR: 8, elbowL: 60, elbowR: 60, armTwistL: -40, armTwistR: -40 };

/** Both arms straight up. */
export const armsUp: Pose = { armL: -170, armR: -170, armOutL: 12, armOutR: 12, elbowL: 10, elbowR: 10 };

/** Arms up in a wide V. */
export const armsV: Pose = { armOutL: 145, armOutR: 145, armL: -10, armR: -10, elbowL: 8, elbowR: 8 };

/** T-pose arms. */
export const armsT: Pose = { armOutL: 90, armOutR: 90 };

/** Boxing guard, left foot forward. */
export const guard: Pose = {
  hipsTurn: -20, torsoTurn: 10, hipsY: -0.04, legL: -14, legR: 12, kneeL: 22, kneeR: 18, legOutL: 6, legOutR: 6,
  armL: -60, armR: -49, armOutL: -10, armOutR: 0, armTwistR: -30, elbowL: 112, elbowR: 123, headPitch: 8, torsoPitch: 6,
};

/** Sword ready stance (right hand holds the sword in front). */
export const swordReady: Pose = {
  hipsTurn: -15, hipsY: -0.06, legL: -18, legR: 14, kneeL: 28, kneeR: 20, legOutL: 6, legOutR: 8,
  armR: -45, elbowR: 50, armOutR: 10, armL: -20, armOutL: 20, elbowL: 60, torsoPitch: 6, prop: -30,
};

/** Sitting on a chair. */
export const sitChair: Pose = { hipsY: -0.45, legL: -88, legR: -88, kneeL: 88, kneeR: 88, footL: 0, footR: 0, legOutL: 5, legOutR: 5 };

/** Sitting on the floor with legs out in front. */
export const sitFloor: Pose = { hipsY: -0.83, legL: -86, legR: -86, kneeL: 8, kneeR: 8, footL: 10, footR: 10, torsoPitch: 10 };

/** Cross-legged on the floor. */
export const crossLegged: Pose = { hipsY: -0.8, legL: -100, legR: -100, legOutL: 50, legOutR: 50, kneeL: 150, kneeR: 150, footL: 10, footR: 10, torsoPitch: 4 };

/** Deep squat with the hands down: the in-between for getting up off the floor. */
export const floorRise: Pose = { hipsY: -0.59, legL: -77, legR: -77, kneeL: 140, kneeR: 140, footL: 45, footR: 45, legOutL: 12, legOutR: 12, torsoPitch: 45, armL: -40, armR: -40, armOutL: 15, armOutR: 15, elbowL: 10, elbowR: 10, headPitch: -15 };

/** Sitting on the floor hugging the knees up (also the in-between when sitting down or getting up). */
export const sitKneesUp: Pose = { hipsY: -0.8, legL: -125, legR: -125, kneeL: 140, kneeR: 140, footL: 10, footR: 10, torsoPitch: 20 };

/** Down on the right knee, left foot planted forward. */
export const kneelR: Pose = { hipsY: -0.42, legL: -80, kneeL: 88, footL: 8, legR: 8, kneeR: 98, footR: -40, torsoPitch: 4 };

/** Both knees on the ground. */
export const kneelBoth: Pose = { hipsY: -0.47, legL: 4, legR: 4, kneeL: 92, kneeR: 92, footL: -40, footR: -40, legOutL: 6, legOutR: 6 };

/** Lying on the back. */
export const lieBack: Pose = { hipsPitch: -88, hipsY: -0.82, headPitch: 10 };

/** Lying face down. */
export const lieFront: Pose = { hipsPitch: 88, hipsY: -0.8, headPitch: -20, armL: -150, armR: -150, armOutL: 30, armOutR: 30, elbowL: 80, elbowR: 80 };

/** Running arms bent at the elbows. */
export const runArms: Pose = { elbowL: 85, elbowR: 85, armOutL: 8, armOutR: 8 };

// ---------------------------------------------------------------------------------------------
// Walk and run cycles. The clip starts with the left foot down in front (contact), the right
// foot strikes at half time. Legs, arms, chest twist, bob and sway are whole-cycle waves so the
// loop is seamless and smooth; knees and feet are keys.
// ---------------------------------------------------------------------------------------------

export interface GaitOpts {
  dur: number;
  /** Leg swing each way (deg). */
  stride: number;
  /** Swing-leg knee bend at passing. */
  knee: number;
  /** Arm swing each way (deg, 0 = arms held). */
  arm: number;
  kneeContact?: number;
  kneeSupport?: number;
  kneePush?: number;
  /** Bob height (m), lowest at contact for walks, highest in the air for runs. */
  bob?: number;
  /** Shift of the bob in cycle turns. */
  bobPhase?: number;
  /** Side-to-side weight shift (m) and roll (deg). */
  sway?: number;
  roll?: number;
  /** Chest twist with the arms and the hip counter-turn (deg). */
  twist?: number;
  hipTwist?: number;
  /** Heel-to-toe ankle roll (deg). */
  foot?: number;
  /** Head nod per step (deg). */
  nod?: number;
  /** Elbow swing (more bend when the arm comes forward). */
  elbowSwing?: number;
  /** Held pose under the motion (lean, arm carriage, crouch...). Knee values add to the knee keys. */
  base?: Pose;
  /** Walking backwards: the leg lifts while it moves back. */
  backward?: boolean;
  /** Thighs reach further forward than back in real gaits (Muybridge plates): constant offset, - = forward. */
  legBias?: number;
  /** Explicit ground speed; otherwise worked out from stride and cycle time. */
  speed?: number;
  /** Extra distance from time in the air (runs, skips). */
  flight?: number;
  /** Arm swing phase shift (turns) for lazy or late arms. */
  armPhase?: number;
  extraWaves?: AnimWave[];
}

export function gait(o: GaitOpts): { keys: AnimKey[]; waves: AnimWave[]; speed: number } {
  const b = o.base ?? {};
  const kb = (side: 'L' | 'R') => (side === 'L' ? b.kneeL ?? 0 : b.kneeR ?? 0);
  const kc = o.kneeContact ?? 5, ks = o.kneeSupport ?? 12, kp = o.kneePush ?? 18, kw = o.knee;
  // Knee schedule for the left leg (forward walking): contact, support, push, swing.
  const sched = o.backward ? [kp, kw, kc, ks] : [kc, ks, kp, kw];
  const fwdFoot = o.foot ?? 12;
  const keys: AnimKey[] = [0, 0.25, 0.5, 0.75, 1].map((t, i) => {
    const iL = i % 4, iR = (i + 2) % 4;
    const pose: Pose = { ...b, kneeL: sched[iL] + kb('L'), kneeR: sched[iR] + kb('R') };
    if (o.legBias) { pose.legL = (b.legL ?? 0) + o.legBias; pose.legR = (b.legR ?? 0) + o.legBias; }
    return { t, pose };
  });
  const s = o.backward ? -1 : 1;
  const waves: AnimWave[] = [
    wv('legL', o.stride, 1, 0.75), wv('legR', o.stride, 1, 0.25),
  ];
  if (o.arm) {
    const ap = o.armPhase ?? 0;
    waves.push(wv('armL', o.arm, 1, 0.25 + ap), wv('armR', o.arm, 1, 0.75 + ap));
  }
  if (o.elbowSwing) waves.push(wv('elbowL', o.elbowSwing, 1, 0.75), wv('elbowR', o.elbowSwing, 1, 0.25));
  if (o.twist) waves.push(wv('torsoTurn', o.twist, 1, 0.25));
  if (o.hipTwist) waves.push(wv('hipsTurn', o.hipTwist, 1, 0.75));
  if (o.bob) waves.push(wv('hipsY', o.bob, 1, o.bobPhase ?? 0, true));
  if (o.sway) waves.push(wv('hipsX', o.sway, 1));
  if (o.roll) waves.push(wv('hipsRoll', o.roll, 1));
  if (fwdFoot) waves.push(wv('footL', s * fwdFoot, 1, 0.25), wv('footR', s * fwdFoot, 1, 0.75));
  if (o.nod) waves.push(wv('headPitch', o.nod, 2, 0.2));
  if (o.extraWaves) waves.push(...o.extraWaves);
  const step = 2 * 2 * LEG * Math.sin(rad(o.stride));
  const speed = o.speed ?? r2(((step * 2) / o.dur) * (1 + (o.flight ?? 0)));
  return { keys, waves, speed };
}
