/**
 * The engine's own clips: the 11 names every character has had since round 1 (idle, walk, run, swing,
 * smash, dive, cheer, jump, hit, wave, sit) as channel data, plus the poses the Animator uses on its own
 * (rise, fall, land, look-around, stretch). Library clips (src/runtime/anim/library*.ts) come on top;
 * these names win when both use the same id, so old games keep their look.
 */
import type { AnimClip, AnimKey, Pose } from './clip';

/** Keys sampled from a function of the cycle (0..1), closed back to the start. */
function sampled(n: number, fn: (u: number) => Pose): AnimKey[] {
  const keys: AnimKey[] = [];
  for (let i = 0; i <= n; i++) keys.push({ t: i / n, pose: fn(i === n ? 0 : i / n), ease: 'linear' });
  return keys;
}

function stride(amp: number, knee: number, arm: number, elbow: number, bob: number, lean: number) {
  return (u: number): Pose => {
    const a = u * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
    return {
      legL: s * amp, legR: -s * amp,
      kneeL: Math.max(0, -c) * knee, kneeR: Math.max(0, c) * knee,
      armL: -s * arm, armR: s * arm,
      elbowL: elbow, elbowR: elbow,
      hipsY: Math.abs(s) * bob,
      torsoPitch: lean,
      footL: Math.max(0, -c) * 8, footR: Math.max(0, c) * 8,
    };
  };
}

const core = (c: Omit<AnimClip, 'tags'> & { tags?: string[] }): AnimClip => ({ tags: [], ...c });

export const CORE_CLIPS: AnimClip[] = [
  core({
    id: 'idle', name: 'Idle', category: 'Idle', about: 'Stands and breathes.', tags: ['stand', 'breathe', 'default'],
    duration: 2.86, loop: true, keys: [{ t: 0, pose: {} }, { t: 1, pose: {} }],
    waves: [{ ch: 'torsoPitch', amp: 1.5, cycles: 1 }, { ch: 'armOutL', amp: -2, cycles: 1 }, { ch: 'armOutR', amp: -2, cycles: 1 }, { ch: 'headPitch', amp: 1.2, cycles: 1 }],
  }),
  core({
    id: 'walk', name: 'Walk', category: 'Walk', about: 'An easy walk; plays faster or slower with the real speed.', tags: ['walk', 'default'],
    duration: 0.7, loop: true, speed: 1.4, keys: sampled(16, stride(18, 35, 14, 25, 0.02, 6)),
  }),
  core({
    id: 'run', name: 'Run', category: 'Run', about: 'A full run with pumping arms.', tags: ['run', 'default'],
    duration: 0.42, loop: true, speed: 5, keys: sampled(16, stride(46, 75, 40, 80, 0.07, 15)),
  }),
  core({
    id: 'swing', name: 'Swing', category: 'Sports', about: 'A forehand swing with the right hand (racket, bat or sword).', tags: ['hit', 'racket', 'tennis', 'badminton'], prop: 'racket',
    duration: 0.45, loop: false, keys: [
      { t: 0, pose: { armR: -25, armOutR: 15, elbowR: 50 } },
      { t: 0.35, pose: { torsoTurn: -40, armR: 20, armOutR: 60, elbowR: 55, kneeL: 15, kneeR: 15, hipsY: -0.03 }, ease: 'out' },
      { t: 0.6, pose: { torsoTurn: 35, armR: -85, armOutR: 30, elbowR: 20, prop: 60, kneeL: 10, kneeR: 10, hipsY: -0.02 }, ease: 'in' },
      { t: 0.8, pose: { torsoTurn: 45, armR: -100, armOutR: 5, elbowR: 70, prop: 40 } },
      { t: 1, pose: {} },
    ],
  }),
  core({
    id: 'smash', name: 'Smash', category: 'Sports', about: 'Jumps and whips the right arm down from above the head.', tags: ['hit', 'racket', 'overhead', 'jump'], prop: 'racket',
    duration: 0.6, loop: false, keys: [
      { t: 0, pose: { kneeL: 25, kneeR: 25, legL: -10, legR: -10, hipsY: -0.04 } },
      { t: 0.45, pose: { armR: -170, armOutR: 20, elbowR: 40, armL: -60, armOutL: 30, torsoPitch: -18, hipsY: 0.26 }, ease: 'out' },
      { t: 0.75, pose: { armR: -20, elbowR: 20, armL: -30, armOutL: 10, torsoPitch: 22, prop: 90, hipsY: 0.12 }, ease: 'in' },
      { t: 1, pose: {} },
    ],
  }),
  core({
    id: 'dive', name: 'Dive', category: 'Sports', about: 'Throws itself forward with both arms out, then gets back up.', tags: ['dive', 'save', 'reach'],
    duration: 0.8, loop: false, keys: [
      { t: 0, pose: {} },
      { t: 0.4, pose: { torsoPitch: 75, hipsPitch: 25, hipsY: -0.25, armL: -120, armR: -120, armOutL: 20, armOutR: 20, elbowL: 10, elbowR: 10, legL: -20, legR: -40, kneeL: 60, kneeR: 30 }, ease: 'out' },
      { t: 0.6, pose: { torsoPitch: 75, hipsPitch: 25, hipsY: -0.25, armL: -120, armR: -120, armOutL: 20, armOutR: 20, elbowL: 10, elbowR: 10, legL: -20, legR: -40, kneeL: 60, kneeR: 30 } },
      { t: 1, pose: {} },
    ],
  }),
  core({
    id: 'cheer', name: 'Cheer', category: 'Emotes', about: 'Both arms up, hopping with joy.', tags: ['win', 'happy', 'celebrate', 'victory'],
    duration: 1.05, loop: true, keys: [
      { t: 0, pose: { armL: -165, armR: -165, armOutL: 25, armOutR: 25, elbowL: 20, elbowR: 20, kneeL: 20, kneeR: 20, headPitch: -10, torsoPitch: -5 } },
      { t: 1, pose: { armL: -165, armR: -165, armOutL: 25, armOutR: 25, elbowL: 20, elbowR: 20, kneeL: 20, kneeR: 20, headPitch: -10, torsoPitch: -5 } },
    ],
    waves: [{ ch: 'hipsY', amp: 0.12, cycles: 1, abs: true }, { ch: 'kneeL', amp: -20, cycles: 1, abs: true }, { ch: 'kneeR', amp: -20, cycles: 1, abs: true }, { ch: 'armL', amp: -10, cycles: 1 }, { ch: 'armR', amp: 10, cycles: 1 }],
  }),
  core({
    id: 'jump', name: 'Jump', category: 'Jump & fall', about: 'Crouches, springs up and lands (the body rises in the clip).', tags: ['jump', 'hop'],
    duration: 0.7, loop: false, keys: [
      { t: 0, pose: {} },
      { t: 0.25, pose: { kneeL: 60, kneeR: 60, legL: -30, legR: -30, hipsY: -0.12, armL: 20, armR: 20, torsoPitch: 12 }, ease: 'out' },
      { t: 0.5, pose: { hipsY: 0.5, armL: -40, armR: -40, armOutL: 30, armOutR: 30, kneeL: 10, kneeR: 10, footL: -20, footR: -20 }, ease: 'out' },
      { t: 0.8, pose: { kneeL: 40, kneeR: 40, legL: -20, legR: -20, hipsY: -0.08, armOutL: 15, armOutR: 15, torsoPitch: 10 }, ease: 'in' },
      { t: 1, pose: {} },
    ],
  }),
  core({
    id: 'hit', name: 'Hit', category: 'Reactions', about: 'Knocked back for a moment.', tags: ['hurt', 'damage', 'ouch'],
    duration: 0.4, loop: false, keys: [
      { t: 0, pose: {} },
      { t: 0.45, pose: { torsoPitch: -25, headPitch: -20, armL: -50, armR: -50, armOutL: 40, armOutR: 40, hipsY: -0.05 }, ease: 'out' },
      { t: 1, pose: {} },
    ],
  }),
  core({
    id: 'wave', name: 'Wave', category: 'Emotes', about: 'Waves hello with the right hand.', tags: ['hello', 'hi', 'bye', 'greet'],
    duration: 1.2, loop: false, keys: [
      { t: 0, pose: {} },
      { t: 0.15, pose: { armR: -160, armOutR: 25, elbowR: 30, headRoll: 4 }, ease: 'out' },
      { t: 0.27, pose: { armR: -160, armOutR: 48, elbowR: 30, headRoll: 5, headTurn: -6 } },
      { t: 0.39, pose: { armR: -160, armOutR: 2, elbowR: 40, headRoll: 3, headTurn: -2 } },
      { t: 0.51, pose: { armR: -160, armOutR: 48, elbowR: 30, headRoll: 5, headTurn: -6 } },
      { t: 0.63, pose: { armR: -160, armOutR: 2, elbowR: 40, headRoll: 3, headTurn: -2 } },
      { t: 0.75, pose: { armR: -160, armOutR: 48, elbowR: 30, headRoll: 5, headTurn: -6 } },
      { t: 0.85, pose: { armR: -160, armOutR: 25, elbowR: 30, headRoll: 3 } },
      { t: 1, pose: {} },
    ],
  }),
  core({
    id: 'sit', name: 'Sit', category: 'Sit & lie', about: 'Sits on a chair-height seat.', tags: ['sit', 'seat', 'chair'],
    duration: 3, loop: true, keys: [
      { t: 0, pose: { hipsY: -0.31, legL: -85, legR: -85, kneeL: 85, kneeR: 85, torsoPitch: 5, armL: -20, armR: -20, armOutL: -10, armOutR: -10, elbowL: 60, elbowR: 60 } },
      { t: 1, pose: { hipsY: -0.31, legL: -85, legR: -85, kneeL: 85, kneeR: 85, torsoPitch: 5, armL: -20, armR: -20, armOutL: -10, armOutR: -10, elbowL: 60, elbowR: 60 } },
    ],
    waves: [{ ch: 'torsoPitch', amp: 1, cycles: 1 }],
  }),
  // ---- poses the Animator picks on its own ----
  core({
    id: 'rise', name: 'Rising', category: 'Jump & fall', about: 'In the air on the way up: knees tucked, arms lifting.', tags: ['jump', 'air', 'up'],
    duration: 0.6, loop: true, keys: [
      { t: 0, pose: { legL: -40, legR: -15, kneeL: 55, kneeR: 30, armL: -55, armR: -40, armOutL: 30, armOutR: 35, elbowL: 30, elbowR: 25, torsoPitch: -4, headPitch: -6, footL: -15, footR: -20 } },
      { t: 1, pose: { legL: -40, legR: -15, kneeL: 55, kneeR: 30, armL: -55, armR: -40, armOutL: 30, armOutR: 35, elbowL: 30, elbowR: 25, torsoPitch: -4, headPitch: -6, footL: -15, footR: -20 } },
    ],
    waves: [{ ch: 'armOutL', amp: 4, cycles: 1 }, { ch: 'armOutR', amp: 4, cycles: 1, phase: 0.5 }],
  }),
  core({
    id: 'fall', name: 'Falling', category: 'Jump & fall', about: 'Dropping: arms out for balance, legs reaching for the ground.', tags: ['fall', 'air', 'down', 'drop'],
    duration: 0.8, loop: true, keys: [
      { t: 0, pose: { legL: -20, legR: -8, kneeL: 25, kneeR: 15, armL: -30, armR: -30, armOutL: 70, armOutR: 70, elbowL: 25, elbowR: 25, torsoPitch: 4, headPitch: 8, footL: 10, footR: 10 } },
      { t: 1, pose: { legL: -20, legR: -8, kneeL: 25, kneeR: 15, armL: -30, armR: -30, armOutL: 70, armOutR: 70, elbowL: 25, elbowR: 25, torsoPitch: 4, headPitch: 8, footL: 10, footR: 10 } },
    ],
    waves: [{ ch: 'armOutL', amp: 10, cycles: 2 }, { ch: 'armOutR', amp: 10, cycles: 2, phase: 0.5 }, { ch: 'legL', amp: 6, cycles: 1 }, { ch: 'legR', amp: -6, cycles: 1 }],
  }),
  core({
    id: 'land', name: 'Land', category: 'Jump & fall', about: 'Soaks up a landing with bent knees.', tags: ['land', 'squash'],
    duration: 0.35, loop: false, keys: [
      { t: 0, pose: {} },
      { t: 0.3, pose: { hipsY: -0.14, kneeL: 55, kneeR: 55, legL: -30, legR: -30, torsoPitch: 18, armL: -25, armR: -25, armOutL: 25, armOutR: 25, footL: 10, footR: 10 }, ease: 'out' },
      { t: 1, pose: {} },
    ],
  }),
  core({
    id: 'look-around', name: 'Look around', category: 'Idle', about: 'Glances left, then right, then back.', tags: ['fidget', 'look', 'idle'],
    duration: 3, loop: false, keys: [
      { t: 0, pose: {} },
      { t: 0.2, pose: { headTurn: 50, torsoTurn: 10, headPitch: -4 } },
      { t: 0.4, pose: { headTurn: 50, torsoTurn: 10, headPitch: -4 } },
      { t: 0.65, pose: { headTurn: -50, torsoTurn: -10, headPitch: -2 } },
      { t: 0.82, pose: { headTurn: -50, torsoTurn: -10 } },
      { t: 1, pose: {} },
    ],
  }),
  core({
    id: 'stretch', name: 'Stretch', category: 'Idle', about: 'Reaches both arms up and stretches the back.', tags: ['fidget', 'stretch', 'idle', 'yawn'],
    duration: 2.6, loop: false, keys: [
      { t: 0, pose: {} },
      { t: 0.3, pose: { armL: -175, armR: -175, armOutL: 10, armOutR: 10, elbowL: 15, elbowR: 15, torsoPitch: -12, headPitch: -15, footL: -12, footR: -12, hipsY: 0.03 } },
      { t: 0.6, pose: { armL: -170, armR: -170, armOutL: 25, armOutR: 25, elbowL: 25, elbowR: 25, torsoPitch: -8, torsoRoll: 12, headPitch: -10, hipsY: 0.02 } },
      { t: 1, pose: {} },
    ],
  }),
];

// The numbers above were measured on the procedural rig (thigh + shin 0.689 m for 1.75 m); channel
// hipsY is in reference metres (thigh + shin 0.9 m), so scale them once to keep the old look exactly.
const RIG_TO_REF = 0.9 / 0.689;
for (const c of CORE_CLIPS) {
  for (const k of c.keys) if (k.pose.hipsY !== undefined) k.pose = { ...k.pose, hipsY: k.pose.hipsY * RIG_TO_REF };
  for (const w of c.waves ?? []) if (w.ch === 'hipsY') w.amp *= RIG_TO_REF;
}

/** The 11 clip names every character has always had. */
export const LEGACY_CLIPS = ['idle', 'walk', 'run', 'swing', 'smash', 'dive', 'cheer', 'jump', 'hit', 'wave', 'sit'] as const;
