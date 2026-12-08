/**
 * Jumps, falls and landings. Take-off and landing poses follow Muybridge's standing broad jump and
 * running high jump plates (deep crouch with arms swung back, full extension with arms thrown
 * forward and up, knees tucked at the top, arms high and knees giving on landing).
 * Split phases (jump-start / jump-rise / jump-apex / fall / land) keep hipsY near 0 so the engine's
 * physics can carry the body; the whole-move clips (jump, jump-tuck, ...) jump in place.
 */
import type { AnimClip, Pose } from './clip';
import { K, kneelR, lieFront, maker, seq, spinEnd, squat, wv } from './library-kit';

export const JUMP_CLIPS: AnimClip[] = [];
const c = maker('Jump & fall', JUMP_CLIPS);

/** Crouch before take-off: knees deep, chest over the knees, arms swung back. */
const load: Pose = { ...squat(85), torsoPitch: 35, armL: 50, armR: 50, armOutL: 6, armOutR: 6, elbowL: 15, elbowR: 15, headPitch: -15 };
/** Take-off: fully extended, toes pointed, arms thrown forward and up. */
const launch: Pose = { hipsY: 0.12, legL: 0, legR: 0, kneeL: 4, kneeR: 4, footL: -35, footR: -35, torsoPitch: 6, armL: -150, armR: -150, armOutL: 10, armOutR: 10, elbowL: 10, elbowR: 10, headPitch: -10 };
/** Ready to land: legs reaching down, knees soft, arms forward for balance. */
const reach: Pose = { legL: -18, legR: -12, kneeL: 22, kneeR: 18, footL: -8, footR: -8, armL: -100, armR: -100, armOutL: 25, armOutR: 25, elbowL: 20, elbowR: 20, torsoPitch: 6 };
/** Landing absorption. */
const absorb: Pose = { ...squat(70), torsoPitch: 26, armL: -60, armR: -60, armOutL: 15, armOutR: 15, elbowL: 30, elbowR: 30 };

c('jump-basic', 'Jump', 'A full jump in place: crouch, spring up with arms swinging high, tuck, land softly.', ['jump', 'default', 'platformer'],
  1.0, false, seq(
    [0, 'rest'],
    [0.22, load],
    [0.34, launch, 'out'],
    [0.55, { hipsY: 0.55, legL: -35, legR: -25, kneeL: 50, kneeR: 45, footL: -20, footR: -20, armL: -160, armR: -160 }, 'out'],
    [0.75, { ...reach, hipsY: 0.2 }, 'in'],
    [0.85, absorb, 'out'],
    [1, 'rest'],
  ));

c('jump-start', 'Jump take-off', 'Crouch and spring: the take-off part of a jump, ending in the air.', ['jump', 'take-off', 'phase'],
  0.4, false, seq([0, 'rest'], [0.6, load], [1, { ...launch, hipsY: 0.05 }, 'out']));

c('jump-rise', 'Jump rising', 'Held while going up: legs trailing, arms reaching high.', ['jump', 'air', 'phase', 'up'],
  0.6, true, K([0, { legL: -30, kneeL: 50, legR: -8, kneeR: 28, footL: -20, footR: -25, armL: -140, armR: -140, armOutL: 20, armOutR: 20, elbowL: 20, elbowR: 20, headPitch: -8 }]),
  { waves: [wv('legL', 4, 1), wv('legR', 4, 1, 0.5), wv('armOutL', 4, 1), wv('armOutR', 4, 1)] });

c('jump-apex', 'Jump top', 'The floaty moment at the top of a jump: knees tucked, arms out.', ['jump', 'air', 'phase', 'apex'],
  0.6, true, K([0, { legL: -42, kneeL: 72, legR: -30, kneeR: 62, footL: -10, footR: -10, armOutL: 70, armOutR: 70, armL: -20, armR: -20, elbowL: 30, elbowR: 30, headPitch: 5 }]),
  { waves: [wv('armOutL', 5, 1), wv('armOutR', 5, 1), wv('kneeL', 4, 1)] });

c('fall-loop', 'Fall', 'Dropping down: legs reaching for the ground, arms up and out.', ['fall', 'air', 'phase', 'default'],
  0.8, true, K([0, { legL: -12, kneeL: 22, legR: 4, kneeR: 32, footL: -10, footR: -10, armOutL: 110, armOutR: 110, armL: -20, armR: -20, elbowL: 20, elbowR: 20, headPitch: 10 }]),
  { waves: [wv('armOutL', 8, 2), wv('armOutR', 8, 2, 0.5), wv('legL', 6, 1), wv('legR', 6, 1, 0.5)] });

c('land-soft', 'Land', 'Touches down from a jump, knees give, then stands up.', ['land', 'phase', 'default'],
  0.5, false, seq([0, reach], [0.3, absorb, 'out'], [1, 'rest']));

c('land-hard', 'Hard landing', 'A heavy landing from high up: deep squat, hands touch the ground, slow rise.', ['land', 'heavy', 'impact'],
  1.2, false, seq(
    [0, reach],
    [0.15, { ...squat(125), torsoPitch: 50, headPitch: -20, armL: -40, armR: -40, armOutL: 25, armOutR: 25, elbowL: 10, elbowR: 10 }, 'out'],
    [0.5, { headPitch: -28 }],
    [0.75, { ...squat(60), torsoPitch: 20, armL: -10, armR: -10, armOutL: 12, armOutR: 12, headPitch: 0 }],
    [1, 'rest'],
  ));

c('land-superhero', 'Superhero landing', 'Slams down onto one knee with a fist on the ground, then looks up and rises.', ['land', 'hero', 'epic', 'impact'],
  1.8, false, seq(
    [0, { ...reach, legL: -50, kneeL: 70, hipsY: 0.2 }],
    [0.12, { ...kneelR, torsoPitch: 35, armR: -35, elbowR: 0, armOutR: 15, armL: 30, armOutL: 60, elbowL: 20, headPitch: 25 }, 'out'],
    [0.5, { headPitch: 20 }],
    [0.65, { headPitch: -20 }, 'back'],
    [0.85, { ...squat(40), legOutL: 0, legOutR: 0, armR: 0, armOutR: 8, armL: 0, armOutL: 8, headPitch: -5, torsoPitch: 10, footR: 10 }],
    [1, 'rest'],
  ));

c('land-roll', 'Crouch roll landing', 'Lands and tucks into a forward roll, popping back up to standing.', ['land', 'roll', 'parkour'],
  1.3, false, seq(
    [0, reach],
    [0.15, { ...squat(110), torsoPitch: 55, armL: -80, armR: -80, elbowL: 30, elbowR: 30 }, 'out'],
    [0.35, { hipsPitch: 70, hipsY: -0.62, legL: -115, legR: -115, kneeL: 140, kneeR: 140, footL: 0, footR: 0, torsoPitch: 30, headPitch: 50, armL: -40, armR: -40, elbowL: 90, elbowR: 90 }],
    [0.55, { hipsPitch: 35, hipsY: -0.55 }],
    [0.75, { ...squat(95), hipsPitch: 0, torsoPitch: 35, headPitch: 0, armL: -50, armR: -50, elbowL: 30, elbowR: 30 }, 'out'],
    [1, 'rest'],
  ));

const air1: Pose = { hipsY: 0.55, legL: -40, legR: -30, kneeL: 70, kneeR: 60, footL: -15, footR: -15, armL: -120, armR: -120, armOutL: 30, armOutR: 30, elbowL: 30, elbowR: 30 };
const tuck: Pose = { hipsY: 1.0, legL: -115, legR: -115, kneeL: 140, kneeR: 140, footL: -10, footR: -10, armL: -60, armR: -60, armOutL: -10, armOutR: -10, elbowL: 90, elbowR: 90, torsoPitch: 25, headPitch: 20 };
c('jump-double', 'Double jump', 'Jumps, kicks off the air for a second boost and tucks tight at the top.', ['jump', 'double jump', 'platformer'],
  1.4, false, seq(
    [0, 'rest'], [0.14, load], [0.24, launch, 'out'],
    [0.42, air1, 'out'],
    [0.5, { hipsY: 0.75, legL: 10, legR: 5, kneeL: 0, kneeR: 5, footL: -40, footR: -40, armL: -170, armR: -170, armOutL: 15, armOutR: 15, elbowL: 5, elbowR: 5, torsoPitch: 0, headPitch: -10 }, 'out'],
    [0.66, tuck, 'out'],
    [0.82, { ...reach, hipsY: 0.2, torsoPitch: 6, headPitch: 0 }, 'in'],
    [0.9, absorb, 'out'],
    [1, 'rest'],
  ));

c('jump-double-spin', 'Double jump spin', 'A double jump whose second boost spins a full turn in the air.', ['jump', 'double jump', 'spin', 'platformer'],
  1.4, false, seq(
    [0, 'rest'], [0.14, load], [0.24, launch, 'out'],
    [0.42, { ...air1, hipsTurn: 0 }, 'out'],
    [0.5, { hipsY: 0.75, legL: 0, legR: 0, kneeL: 10, kneeR: 10, footL: -40, footR: -40, armL: -40, armR: -40, armOutL: -10, armOutR: -10, elbowL: 130, elbowR: 130, hipsTurn: 60 }, 'in'],
    [0.66, { hipsY: 1.0, hipsTurn: 300, kneeL: 40, kneeR: 40, legL: -30, legR: -30 }, 'linear'],
    [0.74, { hipsTurn: 360, hipsY: 0.85 }, 'out'],
    [0.84, { ...reach, hipsY: 0.2, hipsTurn: 360 }, 'in'],
    [0.92, { ...absorb, hipsTurn: 360 }, 'out'],
    ...spinEnd(),
  ));

c('jump-long', 'Long jump', 'Run-up step, one-foot take-off, sails through the air and lands with legs reaching forward.', ['jump', 'long jump', 'athletics', 'sport'],
  1.6, false, seq(
    [0, { legL: -30, kneeL: 10, legR: 25, kneeR: 30, armL: 30, armR: -45, elbowL: 80, elbowR: 80, torsoPitch: 8, hipsY: -0.05 }],
    [0.15, { legL: 20, kneeL: 5, footL: -30, legR: -80, kneeR: 90, armL: -120, armR: 40, elbowL: 30, elbowR: 40, torsoPitch: 0, hipsY: 0.15 }, 'out'],
    [0.4, { legL: 10, kneeL: 60, legR: -40, kneeR: 60, armL: -160, armR: -160, armOutL: 20, armOutR: 20, elbowL: 10, elbowR: 10, torsoPitch: -10, hipsY: 0.5 }, 'out'],
    [0.6, { legL: -85, kneeL: 10, legR: -85, kneeR: 10, footL: 10, footR: 10, armL: -60, armR: -60, torsoPitch: 40, hipsY: 0.3 }, 'in'],
    [0.72, { legL: -100, kneeL: 120, legR: -100, kneeR: 120, footL: 30, footR: 30, armL: -80, armR: -80, armOutL: 10, armOutR: 10, torsoPitch: 45, hipsY: -0.5 }, 'out'],
    [0.85, { torsoPitch: 30, armL: -40, armR: -40 }],
    [1, 'rest'],
  ));

c('jump-high', 'High jump', 'Scissor-kick high jump: lead knee drives up, trail leg tucks over the bar, arms high on landing.', ['jump', 'high jump', 'athletics', 'sport'],
  1.3, false, seq(
    [0, { legL: -10, legR: 15, kneeR: 30, kneeL: 10, armL: 30, armR: 30, elbowL: 30, elbowR: 30, hipsY: -0.04 }],
    [0.2, { legR: -100, kneeR: 70, legL: 15, kneeL: 5, footL: -30, armL: -120, armR: -120, armOutL: 15, armOutR: 15, elbowL: 30, elbowR: 30, hipsY: 0.15 }, 'out'],
    [0.45, { hipsY: 0.72, legR: -95, kneeR: 30, legL: -70, kneeL: 100, footL: -20, armL: -150, armR: -150, armOutL: 30, armOutR: 30, torsoPitch: 10 }, 'out'],
    [0.65, { hipsY: 0.35, legR: -20, kneeR: 10, legL: -40, kneeL: 60, armL: -165, armR: -165, armOutL: 20, armOutR: 20, torsoPitch: 0, elbowL: 10, elbowR: 10 }, 'in'],
    [0.8, { ...squat(50), armL: -140, armR: -140 }, 'out'],
    [1, 'rest'],
  ));

c('jump-belly-flop', 'Belly flop', 'Leaps out flat and smacks down on the belly with arms spread, then pushes up.', ['jump', 'funny', 'fail', 'flop'],
  2.6, false, seq(
    [0, 'rest'],
    [0.1, { ...squat(60), armL: 40, armR: 40, torsoPitch: 25 }],
    [0.2, { hipsY: 0.35, hipsPitch: 30, legL: 10, legR: 10, kneeL: 0, kneeR: 0, footL: -30, footR: -30, torsoPitch: 0, armL: 0, armR: 0, armOutL: 90, armOutR: 90 }, 'out'],
    [0.33, { hipsY: 0.05, hipsPitch: 85, headPitch: -25 }, 'in'],
    [0.42, { hipsY: -0.8, hipsPitch: 90, footL: 0, footR: 0 }, 'in'],
    [0.46, { headPitch: -10, armOutL: 95, armOutR: 95 }, 'out'],
    [0.7, { headPitch: -20 }],
    [0.8, { ...lieFront, hipsPitch: 55, hipsY: -0.5, armL: -60, armR: -60, armOutL: 10, armOutR: 10, elbowL: 10, elbowR: 10, kneeL: 90, kneeR: 90, legL: -20, legR: -20, headPitch: -25 }],
    [0.9, { ...squat(90), hipsPitch: 0, torsoPitch: 40, armL: -40, armR: -40, armOutL: 10, armOutR: 10, headPitch: -10 }],
    [1, 'rest'],
  ));

c('jump-wall', 'Wall jump', 'Clinging to a wall on its left, kicks off up and away to the right.', ['jump', 'wall jump', 'platformer', 'parkour', 'ends in air'],
  0.8, false, seq(
    [0, { ...squat(80), hipsRoll: 20, legOutL: 30, armOutL: 80, elbowL: 60, armOutR: 30, elbowR: 40, headTurn: -30 }],
    [0.3, { hipsY: 0.2, kneeL: 5, kneeR: 10, legL: 0, legR: 0, footL: -30, footR: -30, legOutL: 10, hipsRoll: -10, armOutL: 40, armL: -150, armR: -150, armOutR: 40, elbowL: 20, elbowR: 20, torsoPitch: 0, headTurn: -10 }, 'out'],
    [0.6, { hipsY: 0.3, legL: -40, legR: -30, kneeL: 70, kneeR: 60, hipsRoll: -4, footL: -10, footR: -10, armL: -100, armR: -100, armOutL: 50, armOutR: 50 }, 'out'],
    [1, { ...reach, hipsY: 0.15, legOutL: 0, hipsRoll: 0, headTurn: 0, armOutL: 25, armOutR: 25 }],
  ));

c('jump-star', 'Star jump', 'Springs up into a big X with arms and legs spread wide.', ['jump', 'exercise', 'happy', 'star'],
  0.8, false, seq(
    [0, 'rest'], [0.2, { ...squat(50), armL: 10, armR: 10 }],
    [0.45, { hipsY: 0.35, legL: 0, legR: 0, kneeL: 0, kneeR: 0, footL: -30, footR: -30, legOutL: 40, legOutR: 40, armOutL: 150, armOutR: 150, armL: 0, armR: 0, torsoPitch: -4, headPitch: -10 }, 'out'],
    [0.72, { ...squat(45), legOutL: 6, legOutR: 6, armOutL: 20, armOutR: 20, torsoPitch: 12, headPitch: 0, footL: 20, footR: 20 }, 'in'],
    [1, 'rest'],
  ));

c('jump-tuck', 'Tuck jump', 'Jumps and hugs both knees to the chest at the top.', ['jump', 'tuck', 'exercise', 'cannon'],
  0.85, false, seq(
    [0, 'rest'], [0.2, load],
    [0.32, launch, 'out'],
    [0.5, { hipsY: 0.45, legL: -110, legR: -110, kneeL: 140, kneeR: 140, footL: -10, footR: -10, armL: -70, armR: -70, armOutL: -8, armOutR: -8, elbowL: 70, elbowR: 70, torsoPitch: 25, headPitch: 10 }, 'out'],
    [0.75, { ...absorb, headPitch: 0 }, 'in'],
    [1, 'rest'],
  ));

c('jump-pike', 'Pike jump', 'Jumps and folds in half with straight legs out front, touching the toes.', ['jump', 'gymnastics', 'pike'],
  0.9, false, seq(
    [0, 'rest'], [0.2, load], [0.32, launch, 'out'],
    [0.52, { hipsY: 0.5, legL: -90, legR: -90, kneeL: 0, kneeR: 0, footL: -35, footR: -35, torsoPitch: 50, armL: -100, armR: -100, armOutL: 5, armOutR: 5, elbowL: 0, elbowR: 0, headPitch: 15 }, 'out'],
    [0.75, absorb, 'in'],
    [1, 'rest'],
  ));

c('jump-straddle', 'Straddle jump', 'Jumps with legs split wide to the sides and arms reaching out.', ['jump', 'gymnastics', 'cheerleader', 'split'],
  0.9, false, seq(
    [0, 'rest'], [0.2, load], [0.32, launch, 'out'],
    [0.52, { hipsY: 0.5, legL: -60, legR: -60, legOutL: 60, legOutR: 60, kneeL: 0, kneeR: 0, footL: -35, footR: -35, torsoPitch: 20, armL: -60, armR: -60, armOutL: 70, armOutR: 70, elbowL: 0, elbowR: 0 }, 'out'],
    [0.75, { ...absorb, legOutL: 0, legOutR: 0 }, 'in'],
    [1, 'rest'],
  ));

c('hop-one-foot', 'One-foot hop', 'Hops forward on the left foot with the right leg folded up behind.', ['hop', 'play', 'hopscotch'],
  0.5, true, [
    { t: 0, pose: { legL: -5, kneeL: 30, footL: 10, hipsY: -0.05, legR: 15, kneeR: 95, armOutL: 40, armOutR: 40, elbowL: 30, elbowR: 30, torsoPitch: 8 } },
    { t: 0.45, pose: { legL: 8, kneeL: 5, footL: -30, hipsY: 0.1, legR: 10, kneeR: 90, armOutL: 50, armOutR: 50, elbowL: 30, elbowR: 30, torsoPitch: 2 }, ease: 'out' },
    { t: 1, pose: { legL: -5, kneeL: 30, footL: 10, hipsY: -0.05, legR: 15, kneeR: 95, armOutL: 40, armOutR: 40, elbowL: 30, elbowR: 30, torsoPitch: 8 }, ease: 'in' },
  ], { speed: 1.0 });

const bunnyDown: Pose = { ...squat(45), armL: -40, armR: -40, elbowL: 110, elbowR: 110, armOutL: 5, armOutR: 5 };
c('hop-bunny', 'Bunny hops', 'Small springy hops with feet together and hands held up like paws.', ['hop', 'bunny', 'cute', 'easter'],
  0.45, true, [
    { t: 0, pose: bunnyDown },
    { t: 0.5, pose: { hipsY: 0.15, footL: -30, footR: -30, kneeL: 10, kneeR: 10, legL: -5, legR: -5, torsoPitch: 0, armL: -30, armR: -30, elbowL: 110, elbowR: 110, armOutL: 8, armOutR: 8 }, ease: 'out' },
    { t: 1, pose: bunnyDown, ease: 'in' },
  ], { speed: 1.0, waves: [wv('headRoll', 5, 1)] });

const frogDown: Pose = { ...squat(130, 0.2), legOutL: 35, legOutR: 35, torsoPitch: 45, armL: -45, armR: -45, armOutL: 5, armOutR: 5, elbowL: 0, elbowR: 0, headPitch: -30 };
c('hop-frog', 'Frog jump', 'Squats with hands on the ground between the knees, then leaps forward and lands like a frog.', ['hop', 'frog', 'animal', 'funny'],
  1.0, true, [
    { t: 0, pose: frogDown },
    { t: 0.35, pose: { hipsY: 0.3, hipsPitch: 40, legL: 20, legR: 20, legOutL: 10, legOutR: 10, kneeL: 0, kneeR: 0, footL: -35, footR: -35, torsoPitch: 0, armL: -160, armR: -160, armOutL: 15, armOutR: 15, headPitch: -25 }, ease: 'out' },
    { t: 0.7, pose: frogDown, ease: 'in' },
    { t: 1, pose: frogDown },
  ], { speed: 1.4 });

c('jump-spin', 'Spin jump', 'Jumps straight up and spins a full turn with the arms pulled in.', ['jump', 'spin', 'skate', 'twirl'],
  1.0, false, seq(
    [0, 'rest'], [0.22, { ...load, armL: 20, armR: 20 }],
    [0.35, { ...launch, armL: -40, armR: -40, armOutL: -10, armOutR: -10, elbowL: 130, elbowR: 130, hipsTurn: 40 }, 'out'],
    [0.6, { hipsY: 0.5, hipsTurn: 300, kneeL: 20, kneeR: 20 }, 'linear'],
    [0.72, { hipsY: 0.3, hipsTurn: 360 }, 'out'],
    [0.85, { ...absorb, hipsTurn: 360 }, 'in'],
    ...spinEnd(),
  ));

c('jump-platformer', 'Hero jump', 'The classic platformer jump: right fist punched up, left knee raised.', ['jump', 'platformer', 'retro', 'hero'],
  0.9, false, seq(
    [0, 'rest'], [0.18, { ...squat(55), armL: 20, armR: 20, torsoPitch: 15 }],
    [0.4, { hipsY: 0.5, armR: -175, armOutR: 10, elbowR: 0, armL: 30, armOutL: 20, elbowL: 20, legL: -80, kneeL: 90, legR: 5, kneeR: 10, footR: -30, footL: -10, torsoPitch: -2, headPitch: -12 }, 'out'],
    [0.62, { hipsY: 0.3 }, 'in'],
    [0.78, { ...absorb, legL: absorb.legL, kneeL: absorb.kneeL }, 'in'],
    [1, 'rest'],
  ));

c('jump-running', 'Running jump', 'A leap from a run: takes off one foot, strides through the air, lands running.', ['jump', 'run', 'leap', 'gap'],
  0.9, false, seq(
    [0, { legL: -30, kneeL: 12, legR: 22, kneeR: 30, armL: 30, armR: -40, elbowL: 85, elbowR: 85, torsoPitch: 10, hipsY: -0.06 }],
    [0.22, { legL: 25, kneeL: 5, footL: -30, legR: -70, kneeR: 90, armL: -70, armR: 40, hipsY: 0.12, torsoPitch: 6 }, 'out'],
    [0.5, { legL: 25, kneeL: 70, legR: -60, kneeR: 40, footL: -10, armL: -60, armR: 30, armOutL: 20, armOutR: 20, hipsY: 0.4 }, 'out'],
    [0.78, { legR: -25, kneeR: 30, legL: 15, kneeL: 50, armL: -30, armR: 20, hipsY: -0.02 }, 'in'],
    [1, { legR: -20, kneeR: 15, legL: 15, kneeL: 30, footL: 0, armL: 10, armR: -10, armOutL: 8, armOutR: 8, elbowL: 80, elbowR: 80, hipsY: -0.05, torsoPitch: 8 }],
  ));

c('jump-down', 'Step off ledge', 'Steps forward off an edge, drops with arms up and lands in a crouch.', ['step off', 'drop', 'ledge', 'fall'],
  1.0, false, seq(
    [0, 'rest'],
    [0.2, { legR: -40, kneeR: 20, armOutL: 30, armOutR: 30, torsoPitch: 5 }],
    [0.38, { legR: -15, kneeR: 25, legL: -5, kneeL: 30, footL: -15, footR: -10, armOutL: 90, armOutR: 90, armL: -40, armR: -40, elbowL: 20, elbowR: 20, torsoPitch: 0, headPitch: 15 }],
    [0.65, { ...squat(85), torsoPitch: 30, armL: -70, armR: -70, armOutL: 20, armOutR: 20, headPitch: 0 }, 'in'],
    [1, 'rest'],
  ));

c('fall-flail', 'Flailing fall', 'Falling from a height, arms windmilling and legs pedalling in panic.', ['fall', 'panic', 'funny', 'air'],
  0.8, true, K([0, { armL: -90, armR: -90, armOutL: 40, armOutR: 40, elbowL: 20, elbowR: 20, legL: -30, legR: -30, kneeL: 50, kneeR: 50, headPitch: -15, torsoPitch: -8 }]),
  { waves: [wv('armL', 70, 1), wv('armR', 70, 1, 0.5), wv('legL', 25, 2), wv('legR', 25, 2, 0.5), wv('kneeL', 25, 2, 0.25), wv('kneeR', 25, 2, 0.75), wv('headRoll', 8, 1)] });

c('fall-skydive', 'Skydive', 'Belly-down free fall, arms and legs spread wide and steady.', ['fall', 'skydive', 'air', 'parachute'],
  2, true, K([0, { hipsPitch: 85, armL: -40, armR: -40, armOutL: 100, armOutR: 100, elbowL: 40, elbowR: 40, legL: 15, legR: 15, legOutL: 30, legOutR: 30, kneeL: 40, kneeR: 40, headPitch: -40 }]),
  { waves: [wv('armOutL', 5, 1), wv('armOutR', 5, 1, 0.5), wv('hipsRoll', 4, 1), wv('kneeL', 5, 2), wv('kneeR', 5, 2, 0.5)] });

c('fall-pencil', 'Pencil drop', 'Falls straight like a pencil: arms straight up, legs together, toes pointed.', ['fall', 'drop', 'water', 'air'],
  1, true, K([0, { armL: -175, armR: -175, armOutL: 5, armOutR: 5, footL: -35, footR: -35, legOutL: -3, legOutR: -3, headPitch: -5 }]),
  { waves: [wv('torsoRoll', 2, 1), wv('armOutL', 3, 1), wv('armOutR', 3, 1, 0.5)] });

c('jump-cannonball', 'Cannonball', 'Leaps up, grabs both knees into a ball and drops: ready to splash.', ['jump', 'pool', 'water', 'funny', 'ends in air'],
  1.2, false, seq(
    [0, 'rest'], [0.15, load], [0.3, { ...launch, hipsY: 0.3 }, 'out'],
    [0.5, { hipsY: 0.4, legL: -120, legR: -120, kneeL: 145, kneeR: 145, footL: -10, footR: -10, armL: -60, armR: -60, armOutL: -15, armOutR: -15, elbowL: 80, elbowR: 80, torsoPitch: 30, headPitch: 30 }, 'out'],
    [1, { hipsY: 0.1 }, 'in'],
  ));

const tramp0: Pose = { ...squat(40), armL: 0, armR: 0, armOutL: 25, armOutR: 25 };
c('jump-trampoline', 'Trampoline bounce', 'Big rhythmic bounces with arms sweeping up at the top.', ['jump', 'bounce', 'trampoline', 'loop'],
  1.0, true, [
    { t: 0, pose: tramp0 },
    { t: 0.5, pose: { hipsY: 0.9, legL: 0, legR: 0, kneeL: 0, kneeR: 0, footL: -30, footR: -30, armOutL: 140, armOutR: 140, armL: -10, armR: -10, torsoPitch: -3, headPitch: -10 }, ease: 'out' },
    { t: 1, pose: tramp0, ease: 'in' },
  ]);

c('land-wobble', 'Wobbly landing', 'Lands on the toes at an edge and windmills the arms to keep from tipping over.', ['land', 'balance', 'funny', 'edge'],
  1.6, false, seq(
    [0, reach],
    [0.12, { ...squat(55), armL: -60, armR: -60 }, 'out'],
    [0.25, { hipsY: 0.02, legL: 0, legR: 0, kneeL: 5, kneeR: 5, footL: -20, footR: -20, torsoPitch: 20, armL: -150, armR: 20, armOutL: 30, armOutR: 30, elbowL: 10, elbowR: 10 }],
    [0.4, { armL: 20, armR: -150, torsoPitch: 25 }],
    [0.55, { armL: -150, armR: 20, torsoPitch: 12 }],
    [0.7, { armL: -90, armR: -90, torsoPitch: -8, footL: 5, footR: 5 }],
    [0.85, { armL: -20, armR: -20, torsoPitch: 2, footL: 0, footR: 0 }],
    [1, 'rest'],
  ));
