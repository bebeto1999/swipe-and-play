/** Magic, sitting and lying, reactions, swimming and flying, vehicles and still poses. */
import type { AnimClip, Pose } from './clip';
import {
  armsCrossed, armsT, armsUp, breath, crossLegged, cycle, handsOnHips, K, kneelBoth, kneelR, lieBack, lieFront, maker, ready, seq,
  floorRise, sitChair, sitFloor, sitKneesUp, squat, wv,
} from './library-kit';

export const MAGIC_CLIPS: AnimClip[] = [];
export const SIT_CLIPS: AnimClip[] = [];
export const REACTION_CLIPS: AnimClip[] = [];
export const SWIM_FLY_CLIPS: AnimClip[] = [];
export const VEHICLE_CLIPS: AnimClip[] = [];
export const POSE_CLIPS: AnimClip[] = [];
const mg = maker('Magic', MAGIC_CLIPS);
const st = maker('Sit & lie', SIT_CLIPS);
const re = maker('Reactions', REACTION_CLIPS);
const sw = maker('Swim & fly', SWIM_FLY_CLIPS);
const ve = maker('Vehicles', VEHICLE_CLIPS);
const po = maker('Poses', POSE_CLIPS);

// ------------------------------------------------------------------------------------ Magic
const palmsOut: Pose = { armL: -88, armR: -88, armOutL: 8, armOutR: 8, elbowL: 15, elbowR: 15, armTwistL: -60, armTwistR: -60 };
mg('cast-ready', 'Magic ready', 'Hands held low at the sides with fingers spread, crackling with power, ready to cast.', ['magic', 'ready', 'wizard', 'loop'],
  2, true, K([0, { ...ready(15), armOutL: 35, armOutR: 35, armL: -15, armR: -15, elbowL: 30, elbowR: 30, armTwistL: 60, armTwistR: 60, headPitch: 5 }]),
  { waves: [wv('armOutL', 3, 6), wv('armOutR', 3, 6, 0.5), wv('elbowL', 4, 4), wv('elbowR', 4, 4, 0.5), ...breath(1)] });
mg('cast-fireball', 'Cast fireball', 'Gathers fire at the right hip with both hands, then pushes it forward in a burst.', ['magic', 'fire', 'fireball', 'attack', 'spell'],
  1.2, false, seq(
    [0, 'rest'],
    [0.35, { armL: -20, armR: 10, armOutL: 5, armOutR: 25, elbowL: 100, elbowR: 90, armTwistL: -40, armTwistR: -40, torsoTurn: -30, ...squat(30), legL: -20, legR: 0 }],
    [0.5, { ...palmsOut, torsoTurn: 15, torsoPitch: 12, legL: -30, kneeL: 40, legR: 20, kneeR: 10, hipsY: -0.08 }, 'out'],
    [0.75, { torsoPitch: 10 }],
    [1, 'rest'],
  ));
mg('cast-lightning', 'Call lightning', 'Raises both arms to the sky to call down lightning, then sweeps them down to strike.', ['magic', 'lightning', 'storm', 'spell'],
  1.6, false, seq(
    [0, 'rest'],
    [0.35, { ...armsUp, armOutL: 25, armOutR: 25, elbowL: 5, elbowR: 5, torsoPitch: -12, headPitch: -30, footL: -15, footR: -15, hipsY: 0.02 }],
    [0.48, { armL: -165, armR: -165 }],
    [0.6, { armL: -70, armR: -70, armOutL: 20, armOutR: 20, elbowL: 10, elbowR: 10, armTwistL: -60, armTwistR: -60, torsoPitch: 20, headPitch: 0, ...squat(40), footL: squat(40).footL, footR: squat(40).footR }, 'in'],
    [0.8, { torsoPitch: 18 }],
    [1, 'rest'],
  ));
mg('cast-beam', 'Channel beam', 'Braced with both palms forward, pouring out a steady beam of magic that pushes back on it.', ['magic', 'beam', 'channel', 'spell', 'loop'],
  1, true, K([0, { ...palmsOut, legL: -30, kneeL: 40, legR: 25, kneeR: 15, hipsY: -0.1, torsoPitch: 8, headPitch: -4 }]),
  { waves: [wv('armL', 2, 8), wv('armR', 2, 8, 0.5), wv('torsoPitch', -2, 2), wv('hipsY', 0.006, 8)] });
mg('cast-earthquake', 'Earthquake slam', 'Raises both fists high and drives them into the ground, sending a shockwave out.', ['magic', 'earth', 'earthquake', 'slam', 'spell'],
  1.4, false, seq(
    [0, 'rest'],
    [0.35, { armL: -175, armR: -175, armOutL: 10, armOutR: 10, elbowL: 40, elbowR: 40, torsoPitch: -10, footL: -10, footR: -10 }],
    [0.5, { ...squat(115), kneeL: 115, legOutL: 15, legOutR: 15, torsoPitch: 50, armL: -45, armR: -45, armOutL: 15, armOutR: 15, elbowL: 0, elbowR: 0 }, 'in'],
    [0.75, { torsoPitch: 48 }],
    [1, 'rest'],
  ));
mg('cast-heal', 'Healing spell', 'Cups glowing hands together, lifts them gently and spreads the healing light out.', ['magic', 'heal', 'support', 'spell'],
  2.2, false, seq(
    [0, 'rest'],
    [0.25, { armL: -50, armR: -50, armOutL: -12, armOutR: -12, elbowL: 80, elbowR: 80, armTwistL: 60, armTwistR: 60, headPitch: 20 }],
    [0.5, { armL: -110, armR: -110, elbowL: 50, elbowR: 50, headPitch: -10, footL: -10, footR: -10, hipsY: 0.01 }],
    [0.7, { armOutL: 70, armOutR: 70, armL: -80, armR: -80, elbowL: 15, elbowR: 15, headPitch: -15 }],
    [1, 'rest'],
  ));
mg('levitate', 'Levitate', 'Floats cross-legged in the air, hands resting on the knees, drifting up and down.', ['magic', 'float', 'meditate', 'levitate', 'loop'],
  3, true, K([0, { ...crossLegged, hipsY: -0.3, armL: -30, armR: -30, armOutL: 25, armOutR: 25, elbowL: 40, elbowR: 40, armTwistL: 50, armTwistR: 50, headPitch: 5 }]),
  { waves: [wv('hipsY', 0.06, 1), wv('hipsRoll', 2, 1, 0.3), wv('armOutL', 3, 1), wv('armOutR', 3, 1)] });
mg('summon', 'Summon', 'Crouches with palms to the ground, then slowly raises the arms as something rises up.', ['magic', 'summon', 'raise', 'spell'],
  2.4, false, seq(
    [0, 'rest'],
    [0.25, { ...squat(70), torsoPitch: 35, armL: -50, armR: -50, armOutL: 35, armOutR: 35, elbowL: 10, elbowR: 10, armTwistL: -70, armTwistR: -70, headPitch: 10 }],
    [0.75, { hipsY: 0.02, legL: 0, legR: 0, kneeL: 0, kneeR: 0, footL: -10, footR: -10, torsoPitch: -10, armL: -150, armR: -150, armOutL: 40, armOutR: 40, armTwistL: 60, armTwistR: 60, headPitch: -25 }, 'in'],
    [0.85, { armL: -155, armR: -155 }],
    [1, 'rest'],
  ));
mg('shield-spell', 'Magic barrier', 'Holds both palms up in front, bracing a glowing shield against attacks.', ['magic', 'shield', 'barrier', 'defend', 'loop'],
  1.5, true, K([0, { ...palmsOut, armL: -100, armR: -100, armOutL: 25, armOutR: 25, elbowL: 30, elbowR: 30, ...squat(35), torsoPitch: -4, headPitch: -8 }]),
  { waves: [wv('armL', 3, 3), wv('armR', 3, 3, 0.5), wv('hipsY', 0.01, 2)] });
mg('teleport', 'Teleport spin', 'Spins fast on the spot, crouching down into a ball to vanish, then pops up.', ['magic', 'teleport', 'vanish', 'spin'],
  1.4, false, seq(
    [0, 'rest'],
    [0.15, { armL: -40, armR: -40, armOutL: -10, armOutR: -10, elbowL: 130, elbowR: 130, footL: -15, footR: -15, hipsY: 0.02 }],
    [0.5, { hipsTurn: 250, ...squat(130), torsoPitch: 55, headPitch: 30, armL: -60, armR: -60, elbowL: 120, elbowR: 120 }, 'in'],
    [0.6, { hipsTurn: 360 }, 'out'],
    [0.8, { hipsTurn: 360, hipsY: 0.05, legL: 0, legR: 0, kneeL: 0, kneeR: 0, footL: -10, footR: -10, torsoPitch: -5, headPitch: -10, armOutL: 70, armOutR: 70, armL: 0, armR: 0, elbowL: 10, elbowR: 10 }, 'out'],
    [0.985, { rest: { hipsTurn: 360 } }],
    [1, { hipsTurn: 0 }, 'step'],
  ));
mg('wand-flick', 'Wand flick', 'A neat swish and flick of a wand in the right hand.', ['magic', 'wand', 'wizard', 'spell'],
  1.0, false, seq(
    [0, 'rest'],
    [0.3, { armR: -70, armOutR: 40, elbowR: 90, armTwistR: 30, torsoTurn: -10 }],
    [0.45, { armR: -95, armOutR: 5, elbowR: 30, torsoTurn: 5 }, 'in'],
    [0.55, { armR: -85, elbowR: 20 }, 'out'],
    [1, 'rest'],
  ), { prop: 'none' });
mg('staff-slam', 'Staff slam', 'Lifts a staff with both hands and slams its foot on the ground: you shall not pass!', ['magic', 'staff', 'wizard', 'slam'],
  1.6, false, seq(
    [0, { armR: -30, elbowR: 70, armOutR: 15 }],
    [0.35, { armR: -120, armL: -110, armOutR: 15, armOutL: -5, elbowR: 80, elbowL: 90, torsoPitch: -10, headPitch: -15, footL: -10, footR: -10 }],
    [0.5, { armR: -45, armL: -50, elbowR: 60, elbowL: 70, torsoPitch: 15, headPitch: 5, ...squat(30), legOutL: 12, legOutR: 12 }, 'in'],
    [0.8, { torsoPitch: 12 }],
    [1, { armR: -30, elbowR: 70, armOutR: 15, armL: 0, elbowL: 0, armOutL: 0, torsoPitch: 0, headPitch: 0, hipsY: 0, legL: 0, legR: 0, kneeL: 0, kneeR: 0, footL: 0, footR: 0, legOutL: 0, legOutR: 0 }],
  ));
mg('conjure-orb', 'Conjure orb', 'Hands circle around a glowing orb in front of the chest, shaping it.', ['magic', 'orb', 'conjure', 'loop'],
  2, true, K([0, { armL: -55, armR: -55, armOutL: 15, armOutR: 15, elbowL: 85, elbowR: 85, armTwistL: -40, armTwistR: 40, headPitch: 20 }]),
  { waves: [wv('armL', 15, 1), wv('armR', 15, 1, 0.5), wv('armOutL', 10, 1, 0.25), wv('armOutR', 10, 1, 0.75), wv('torsoTurn', 4, 1)] });
mg('telekinesis', 'Telekinesis', 'Raises one hand, fingers spread, lifting and steering something with the mind.', ['magic', 'telekinesis', 'psychic', 'force', 'loop'],
  3, true, K([0, { armR: -105, armOutR: 15, elbowR: 25, armTwistR: -60, armL: -10, armOutL: 10, elbowL: 20, headPitch: -12, legL: -15, legR: 10, kneeL: 10 }]),
  { waves: [wv('armR', 10, 1), wv('armOutR', 12, 1, 0.25), wv('elbowR', 3, 9), wv('headTurn', 6, 1, 0.25)] });
mg('hex-point', 'Cast a hex', 'Points a crooked finger, wiggling it to put a spell on someone, cackling.', ['magic', 'witch', 'curse', 'hex', 'spooky'],
  1.8, false, seq(
    [0, 'rest'],
    [0.25, { armR: -85, armOutR: 10, elbowR: 25, armTwistR: -30, torsoPitch: 15, headPitch: 5, armL: -30, armOutL: 25, elbowL: 100, kneeL: 15, kneeR: 15 }],
    [0.35, { elbowR: 40 }], [0.45, { elbowR: 20 }], [0.55, { elbowR: 40 }], [0.65, { elbowR: 20, torsoPitch: -8, headPitch: -20 }],
    [1, 'rest'],
  ));
mg('potion-throw', 'Throw potion', 'Shakes a potion bottle and lobs it underarm.', ['magic', 'potion', 'alchemy', 'throw'],
  1.2, false, seq(
    [0, 'rest'],
    [0.2, { armR: -50, elbowR: 100, armOutR: 10 }], [0.28, { armR: -60 }], [0.36, { armR: -45 }],
    [0.55, { armR: 40, elbowR: 10, armOutR: 15, torsoPitch: 10, kneeL: 15, kneeR: 15 }],
    [0.72, { armR: -110, elbowR: 10, torsoPitch: -2, legL: -15 }, 'out'],
    [1, 'rest'],
  ));
mg('energy-blast', 'Energy blast', 'Cups the hands together at the hip charging a ball of energy, then thrusts both palms forward.', ['magic', 'energy', 'blast', 'anime', 'attack'],
  2.0, false, seq(
    [0, 'rest'],
    [0.4, { ...squat(50), legOutL: 18, legOutR: 18, torsoTurn: -35, armL: 20, armR: 25, armOutL: -5, armOutR: 20, elbowL: 100, elbowR: 95, armTwistL: 40, armTwistR: -40, headTurn: 20 }],
    [0.5, { armL: 25, armR: 30 }],
    [0.6, { torsoTurn: 10, armL: -88, armR: -88, armOutL: -4, armOutR: -4, elbowL: 5, elbowR: 5, armTwistL: -70, armTwistR: -70, headTurn: 0, torsoPitch: 15 }, 'out'],
    [0.85, { torsoPitch: 12 }],
    [1, 'rest'],
  ));
mg('spellbook-cast', 'Read and cast', 'Reads the incantation from an open book in the left hand, then flings out the right hand.', ['magic', 'spellbook', 'wizard', 'spell'],
  2.4, false, seq(
    [0, 'rest'],
    [0.2, { armL: -45, armOutL: 10, elbowL: 100, armTwistL: -40, armR: -40, armOutR: -5, elbowR: 100, headPitch: 25 }],
    [0.55, { headPitch: 22 }],
    [0.68, { armR: -100, armOutR: 40, elbowR: 10, armTwistR: -60, headPitch: -5, torsoTurn: 15, legR: -15 }, 'out'],
    [0.85, {}],
    [1, 'rest'],
  ));
mg('freeze-sweep', 'Ice sweep', 'Sweeps the right arm flat across from left to right, spraying frost in an arc.', ['magic', 'ice', 'freeze', 'spell', 'attack'],
  1.2, false, seq(
    [0, 'rest'],
    [0.3, { armR: -85, armOutR: -18, elbowR: 30, armTwistR: -60, torsoTurn: 35, ...squat(25) }],
    [0.6, { armOutR: 85, elbowR: 0, torsoTurn: -35, legR: -15 }, 'inOut'],
    [0.8, { armOutR: 90 }],
    [1, 'rest'],
  ));

// -------------------------------------------------------------------------------- Sit & lie
// Sit down follows Muybridge's "sitting down on a chair" plate: the chest leans forward ~30
// degrees as the hips go back and down, and comes upright once seated.
st('sit-down', 'Sit down', 'Lowers onto a chair: hips back, chest leaning forward for balance, then settles upright.', ['sit', 'chair', 'sit down'],
  1.4, false, seq(
    [0, 'rest'],
    [0.35, { ...squat(70), torsoPitch: 30, armL: -30, armR: -30, armOutL: 15, armOutR: 15, elbowL: 30, elbowR: 30, headPitch: -10 }],
    [0.7, { ...sitChair, torsoPitch: 22, armL: -20, armR: -20 }, 'out'],
    [1, { ...sitChair, torsoPitch: 0, armL: -15, armR: -15, armOutL: 8, armOutR: 8, elbowL: 50, elbowR: 50, headPitch: 0 }],
  ));
st('sit-idle', 'Sit idle', 'Sits on a chair with the hands resting on the thighs, breathing and looking around.', ['sit', 'chair', 'idle', 'default', 'loop'],
  4, true, K([0, { ...sitChair, armL: -15, armR: -15, armOutL: 8, armOutR: 8, elbowL: 50, elbowR: 50 }]),
  { waves: [...breath(1), wv('headTurn', 10, 1, 0.3), wv('footL', 3, 1)] });
st('sit-stand-up', 'Stand up from chair', 'Leans forward over the feet, pushes on the thighs and stands up.', ['sit', 'chair', 'stand up', 'get up'],
  1.3, false, seq(
    [0, { ...sitChair, armL: -15, armR: -15, armOutL: 8, armOutR: 8, elbowL: 50, elbowR: 50 }],
    [0.35, { torsoPitch: 38, armL: -40, armR: -40, elbowL: 20, elbowR: 20, headPitch: -15 }],
    [0.65, { ...squat(70), torsoPitch: 28, armL: -10, armR: -10, armOutL: 10, armOutR: 10, elbowL: 15, elbowR: 15 }],
    [1, 'rest'],
  ));
st('sit-bored', 'Bored at desk', 'Slouched on a chair with the chin propped on one hand, sighing.', ['sit', 'bored', 'desk', 'school', 'loop'],
  4, true, K([0, { ...sitChair, torsoPitch: 18, armR: -55, armOutR: 10, elbowR: 150, armTwistR: -40, armL: -40, armOutL: 10, elbowL: 90, armTwistL: -50, headRoll: -12, headPitch: 6, hipsPitch: -4 }]),
  { waves: [wv('torsoPitch', -3, 1), wv('headTurn', 5, 1, 0.3), wv('legL', 6, 2)] });
st('sit-leg-crossed', 'Sit with legs crossed', 'Sits back on a chair with one leg crossed over the other, foot bobbing.', ['sit', 'chair', 'relaxed', 'elegant', 'loop'],
  3, true, K([0, { ...sitChair, legL: -95, legOutL: -10, kneeL: 75, footL: -15, legR: -85, kneeR: 88, torsoPitch: -4, armL: -20, armR: -20, armOutL: -5, armOutR: 12, elbowL: 60, elbowR: 50 }]),
  { waves: [wv('footL', 10, 3), wv('kneeL', 4, 3), ...breath(1)] });
st('sit-floor', 'Sit on floor', 'Sits on the floor with legs stretched out, leaning back on the hands.', ['sit', 'floor', 'relax', 'beach', 'loop'],
  4, true, K([0, { ...sitFloor, torsoPitch: -15, armL: 30, armR: 30, armOutL: 20, armOutR: 20, elbowL: 5, elbowR: 5, headPitch: -5 }]),
  { waves: [...breath(1), wv('footL', 6, 1), wv('footR', 6, 1, 0.5)] });
st('sit-cross-legged', 'Sit cross-legged', 'Sits cross-legged on the floor, hands in the lap, relaxed.', ['sit', 'floor', 'cross-legged', 'campfire', 'loop'],
  4, true, K([0, { ...crossLegged, armL: -30, armR: -30, armOutL: 10, armOutR: 10, elbowL: 70, elbowR: 70, headPitch: 8 }]),
  { waves: [...breath(1), wv('torsoRoll', 2, 1), wv('headTurn', 8, 1, 0.2)] });
st('sit-hug-knees', 'Hug knees', 'Sits on the floor hugging its knees to the chest, rocking a little.', ['sit', 'floor', 'sad', 'shy', 'loop'],
  3, true, K([0, { hipsY: -0.82, legL: -120, legR: -120, kneeL: 140, kneeR: 140, footL: 10, footR: 10, torsoPitch: 30, armL: -70, armR: -70, armOutL: -5, armOutR: -5, elbowL: 70, elbowR: 70, headPitch: 25 }]),
  { waves: [wv('torsoPitch', 5, 1), wv('hipsPitch', -4, 1)] });
st('sit-down-floor', 'Sit down on floor', 'Lowers all the way down to sit on the ground with legs out.', ['sit', 'floor', 'sit down'],
  1.6, false, seq(
    [0, 'rest'],
    [0.35, { ...squat(120), torsoPitch: 30, armL: 20, armR: 20, armOutL: 15, armOutR: 15 }],
    [0.6, { ...sitKneesUp, torsoPitch: 0, armL: 35, armR: 35, elbowL: 5, elbowR: 5 }, 'in'],
    [1, { ...sitFloor, torsoPitch: -15, armL: 30, armR: 30, armOutL: 20, armOutR: 20, elbowL: 5, elbowR: 5, headPitch: -5 }],
  ));
st('floor-stand-up', 'Get up from floor', 'From sitting on the floor, rolls forward onto one knee and stands up.', ['sit', 'floor', 'stand up', 'get up'],
  1.6, false, seq(
    [0, { ...sitFloor, torsoPitch: -15, armL: 30, armR: 30, armOutL: 20, armOutR: 20, elbowL: 5, elbowR: 5 }],
    [0.3, { ...sitKneesUp, torsoPitch: 40, armL: -50, armR: -50, armOutL: 15, armOutR: 15 }],
    [0.6, { ...floorRise }],
    [1, 'rest'],
  ));
st('lie-down', 'Lie down', 'Sits down and lies back flat, settling in.', ['lie', 'rest', 'lie down', 'bed'],
  2.2, false, seq(
    [0, 'rest'],
    [0.3, { ...squat(120), torsoPitch: 30, armL: 20, armR: 20, armOutL: 15, armOutR: 15 }],
    [0.45, { ...sitKneesUp, torsoPitch: 0, armL: 30, armR: 30, armOutL: 20, armOutR: 20 }, 'in'],
    [0.6, { ...sitFloor, torsoPitch: -10, armL: 30, armR: 30, armOutL: 20, armOutR: 20 }, 'in'],
    [0.85, { ...lieBack, torsoPitch: 0, armL: 0, armR: 0, armOutL: 15, armOutR: 15, elbowL: 10, elbowR: 10, legL: 0, legR: 0, kneeL: 5, kneeR: 5, footL: 0, footR: 0 }],
    [1, { headPitch: 5 }],
  ));
st('lie-idle', 'Lie on back', 'Lies flat on its back, hands behind the head, one knee up, relaxing.', ['lie', 'relax', 'sky', 'grass', 'loop'],
  4, true, K([0, { ...lieBack, armL: -150, armR: -150, armOutL: 40, armOutR: 40, elbowL: 130, elbowR: 130, legR: -40, kneeR: 80, footR: 20 }]),
  { waves: [...breath(1, 1.5), wv('legR', 4, 1), wv('footL', 6, 2)] });
st('sleep', 'Sleep', 'Asleep on its back, chest rising and falling slowly with the odd twitch.', ['sleep', 'lie', 'night', 'tired', 'loop'],
  5, true, seq(
    [0, { ...lieBack, armL: -10, armR: -30, armOutL: 15, armOutR: 5, elbowL: 20, elbowR: 90, armTwistR: -50, headRoll: 15, headPitch: 15 }],
    [0.6, { footL: 0 }],
    [0.65, { footL: 15, elbowL: 30 }, 'out'],
    [0.75, { footL: 0, elbowL: 20 }],
  ), { waves: [wv('torsoPitch', -2.5, 2), wv('headPitch', 1.5, 2, 0.1), wv('armOutL', 1.5, 2)] });
st('lie-front', 'Lie on tummy', 'Lies on its front propped up on the elbows, chin in hands, feet kicking.', ['lie', 'front', 'read', 'kid', 'loop'],
  3, true, K([0, { ...lieFront, hipsY: -0.86, armL: -120, armR: -120, armOutL: 10, armOutR: 10, elbowL: 130, elbowR: 130, armTwistL: -20, armTwistR: -20, headPitch: -35, kneeL: 80, kneeR: 80, legL: 0, legR: 0, torsoPitch: -25 }]),
  { waves: [wv('kneeL', 30, 1), wv('kneeR', 30, 1, 0.5), wv('headRoll', 6, 1)] });
st('kneel-down', 'Kneel down', 'Steps forward and goes down onto the right knee.', ['kneel', 'propose', 'knight', 'down'],
  1.2, false, seq([0, 'rest'], [0.35, { legL: -45, kneeL: 40, torsoPitch: 5 }], [1, { ...kneelR, armL: -40, armOutL: 10, elbowL: 50, armR: 0, armOutR: 8 }, 'out']));
st('kneel-idle', 'Kneel idle', 'Rests down on one knee with a forearm across the raised knee, looking around.', ['kneel', 'rest', 'wait', 'loop'],
  4, true, K([0, { ...kneelR, armL: -40, armOutL: 10, elbowL: 50, armR: 0, armOutR: 8, elbowR: 10 }]), { waves: [...breath(1), wv('headTurn', 15, 1)] });
st('pray', 'Pray', 'Kneels on both knees with palms together and head bowed.', ['pray', 'kneel', 'hope', 'church', 'loop'],
  4, true, K([0, { ...kneelBoth, armL: -7, armR: -7, armOutL: -17, armOutR: -17, elbowL: 120, elbowR: 120, armTwistL: -31, armTwistR: -31, headPitch: 30, torsoPitch: 5 }]),
  { waves: breath(1) });
st('sit-ledge', 'Sit on ledge', 'Sits on a high edge with the legs dangling and swinging, hands on the edge.', ['sit', 'ledge', 'wall', 'relax', 'loop'],
  2.4, true, K([0, { ...sitChair, legL: -80, legR: -80, kneeL: 75, kneeR: 75, armL: 10, armR: 10, armOutL: 20, armOutR: 20, elbowL: 5, elbowR: 5, torsoPitch: 6, headPitch: 10 }]),
  { waves: [wv('kneeL', 25, 1), wv('kneeR', 25, 1, 0.5), wv('headTurn', 10, 1, 0.2)] });
st('sit-relax', 'Lean back relaxed', 'Leans back in a chair with hands behind the head, feet out, totally chill.', ['sit', 'chair', 'relax', 'chill', 'loop'],
  4, true, K([0, { ...sitChair, legL: -70, legR: -70, kneeL: 40, kneeR: 40, hipsY: -0.47, hipsPitch: -12, torsoPitch: -6, armL: -150, armR: -150, armOutL: 40, armOutR: 40, elbowL: 130, elbowR: 130, headPitch: -5 }]),
  { waves: [...breath(1, 1.3), wv('footR', 8, 2)] });
st('meditate', 'Meditate', 'Sits cross-legged with straight back, hands on knees and eyes closed, breathing deeply.', ['meditate', 'yoga', 'calm', 'zen', 'loop'],
  6, true, K([0, { ...crossLegged, torsoPitch: 0, armL: -25, armR: -25, armOutL: 28, armOutR: 28, elbowL: 30, elbowR: 30, armTwistL: 60, armTwistR: 60, headPitch: 4 }]),
  { waves: breath(1, 2) });

// ------------------------------------------------------------------------------- Reactions
re('surprised', 'Surprised', 'Jolts back with wide arms and raised head: whoa!', ['surprised', 'whoa', 'shock', 'startle'],
  1.2, false, seq(
    [0, 'rest'],
    [0.15, { torsoPitch: -12, headPitch: -12, armOutL: 40, armOutR: 40, armL: -30, armR: -30, elbowL: 50, elbowR: 50, legR: 12, kneeR: 10, hipsY: 0.02 }, 'out'],
    [0.6, { torsoPitch: -8 }],
    [1, 'rest'],
  ));
re('scared-jump', 'Scared jump', 'Leaps into the air in fright, knees up and arms flung, and lands shaking.', ['scared', 'fright', 'jump', 'cartoon'],
  1.2, false, seq(
    [0, 'rest'],
    [0.1, { ...squat(25), armL: -20, armR: -20 }],
    [0.3, { hipsY: 0.45, legL: -60, legR: -50, kneeL: 80, kneeR: 90, armOutL: 120, armOutR: 120, armL: -30, armR: -30, elbowL: 30, elbowR: 30, headPitch: -20, torsoPitch: -10 }, 'out'],
    [0.5, { ...squat(40), armOutL: 20, armOutR: 20, armL: -60, armR: -60, elbowL: 120, elbowR: 120, headPitch: 10, torsoPitch: 15 }, 'in'],
    [0.75, { hipsY: squat(30).hipsY }],
    [1, 'rest'],
  ), { waves: [wv('armOutL', 2, 12), wv('armOutR', 2, 12, 0.5)] });
re('slip', 'Slip and fall', 'Feet shoot out from under it on something slippery; lands on its back and gets up.', ['slip', 'banana', 'fall', 'funny', 'fail'],
  2.6, false, seq(
    [0, 'rest'],
    [0.08, { legL: -40, kneeL: 5, footL: 20, armOutL: 60, armOutR: 60 }],
    [0.2, { hipsY: 0.1, hipsPitch: -60, legL: -90, legR: -60, kneeL: 0, kneeR: 20, armL: -120, armR: -120, armOutL: 50, armOutR: 50, headPitch: 20 }, 'out'],
    [0.32, { ...lieBack, legL: -20, legR: -10, kneeL: 20, kneeR: 30, armL: -90, armR: -90, armOutL: 70, armOutR: 70, headPitch: 15 }, 'in'],
    [0.38, { hipsY: -0.76 }, 'out'], [0.44, { hipsY: -0.82 }, 'bounce'],
    [0.6, { headPitch: 25 }],
    [0.75, { ...sitKneesUp, hipsPitch: 0, torsoPitch: 25, armL: 20, armR: 20, armOutL: 25, armOutR: 25, elbowL: 10, elbowR: 10 }],
    [0.88, { ...floorRise, legR: floorRise.legR, kneeR: floorRise.kneeR, footR: floorRise.footR }],
    [1, 'rest'],
  ));
re('trip', 'Trip and stumble', 'Catches a toe, lurches forward with arms flailing, and just catches itself.', ['trip', 'stumble', 'clumsy', 'funny'],
  1.4, false, seq(
    [0, 'rest'],
    [0.15, { legR: 20, kneeR: 40, footR: -20, torsoPitch: 20, armL: -30, armR: -30 }],
    [0.3, { torsoPitch: 45, hipsPitch: 10, legL: -45, kneeL: 40, legR: 30, kneeR: 10, armL: -120, armR: -60, armOutL: 40, armOutR: 50, headPitch: -20, hipsY: -0.1 }],
    [0.45, { legR: -40, kneeR: 50, legL: 15, kneeL: 20, armL: -60, armR: -140, torsoPitch: 35 }],
    [0.65, { ...squat(40), legL: -30, torsoPitch: 20, hipsPitch: 0, armL: -40, armR: -40, armOutL: 40, armOutR: 40, headPitch: 0 }],
    [1, 'rest'],
  ));
re('dizzy', 'Dizzy', 'Wobbling in a circle with the head lolling, about to topple over.', ['dizzy', 'stunned', 'confused', 'loop'],
  2, true, K([0, { armOutL: 30, armOutR: 30, elbowL: 30, elbowR: 30, kneeL: 12, kneeR: 12, hipsY: -0.02 }]),
  { waves: [wv('hipsRoll', 7, 1), wv('hipsPitch', 5, 1, 0.25), wv('torsoRoll', -6, 1, 0.1), wv('headRoll', 15, 1, 0.2), wv('headPitch', 10, 1, 0.45), wv('armOutL', 15, 1), wv('armOutR', -15, 1)] });
re('sneeze', 'Sneeze', 'Ah... ah... head rears back, then a big sneeze doubles it forward.', ['sneeze', 'cold', 'sick', 'funny'],
  1.8, false, seq(
    [0, 'rest'],
    [0.2, { headPitch: -15, torsoPitch: -5 }], [0.35, { headPitch: -10 }], [0.5, { headPitch: -28, torsoPitch: -14, armR: -50, elbowR: 130, armOutR: 15 }],
    [0.58, { headPitch: 30, torsoPitch: 30, hipsY: -0.04, kneeL: 15, kneeR: 15, armR: -60, elbowR: 145 }, 'in'],
    [0.75, { headPitch: 10, torsoPitch: 10 }],
    [1, 'rest'],
  ));
re('bonk', 'Bonked by ball', 'Something bonks it on the head: it ducks, clutches its head and staggers.', ['hit', 'ball', 'bonk', 'funny', 'ouch'],
  1.4, false, seq(
    [0, 'rest'],
    [0.1, { headPitch: 30, torsoPitch: 15, kneeL: 25, kneeR: 25, hipsY: -0.06 }, 'out'],
    [0.3, { armL: -155, armR: -155, armOutL: 60, armOutR: 60, armTwistL: -64, armTwistR: -64, elbowL: 132, elbowR: 132, headPitch: 20, headRoll: 10 }],
    [0.45, { hipsX: 0.04, hipsRoll: 4, headRoll: -10, legOutL: 10 }], [0.6, { hipsX: -0.04, hipsRoll: -4, headRoll: 10, legOutL: 0, legOutR: 10 }],
    [0.75, { hipsX: 0, hipsRoll: 0, headRoll: 0, legOutR: 0 }],
    [1, 'rest'],
  ));
re('celebrate-win', 'Celebrate win', 'Wins! Crouches, then explodes up with both fists punching the air, and a little dance.', ['win', 'victory', 'celebrate', 'happy'],
  2.2, false, seq(
    [0, 'rest'],
    [0.12, { ...squat(60), armL: -40, armR: -40, elbowL: 130, elbowR: 130, armOutL: 10, armOutR: 10, headPitch: 15 }],
    [0.3, { hipsY: 0.35, legL: -15, legR: 10, kneeL: 40, kneeR: 30, footL: -25, footR: -25, armL: -170, armR: -170, armOutL: 25, armOutR: 25, elbowL: 10, elbowR: 10, torsoPitch: -8, headPitch: -25 }, 'out'],
    [0.45, { ...squat(30), armL: -160, armR: -160, headPitch: -15 }, 'in'],
    [0.55, { hipsX: 0.04, hipsRoll: 5, armL: -60, armR: -150, elbowL: 120, elbowR: 30 }],
    [0.68, { hipsX: -0.04, hipsRoll: -5, armL: -150, armR: -60, elbowL: 30, elbowR: 120 }],
    [0.8, { hipsX: 0, hipsRoll: 0, armL: -160, armR: -160, elbowL: 20, elbowR: 20 }],
    [1, 'rest'],
  ));
re('lose', 'Disappointed loss', 'Loses: hands go to the head, then the arms drop and the shoulders slump.', ['lose', 'loss', 'sad', 'defeat', 'game over'],
  2.6, false, seq(
    [0, 'rest'],
    [0.2, { armL: -155, armR: -155, armOutL: 60, armOutR: 60, armTwistL: -64, armTwistR: -64, elbowL: 132, elbowR: 132, headPitch: -15, torsoPitch: -8 }],
    [0.45, { armOutL: 3, armOutR: 3, armL: -5, armR: -5, elbowL: 5, elbowR: 5, armTwistL: 0, armTwistR: 0, headPitch: 32, torsoPitch: 16, kneeL: 8, kneeR: 8, hipsY: -0.02 }, 'in'],
    [0.75, { headPitch: 28, torsoPitch: 14 }],
    [1, { headPitch: 25, torsoPitch: 12 }],
  ));
re('gasp', 'Gasp', 'Both hands fly to the mouth in shock.', ['gasp', 'shock', 'omg', 'surprised'],
  1.6, false, seq([0, 'rest'], [0.15, { armL: -56, armR: -56, armOutL: -17, armOutR: -17, elbowL: 133, elbowR: 133, armTwistL: -36, armTwistR: -36, torsoPitch: -10, headPitch: -6, legR: 10 }, 'out'], [0.75, { torsoPitch: -6 }], [1, 'rest']));
re('cringe', 'Cringe', 'Turns away wincing, shoulders up, one hand raised: ugh, awkward.', ['cringe', 'awkward', 'yikes', 'embarrassed'],
  1.6, false, seq([0, 'rest'], [0.2, { torsoTurn: -25, headTurn: -35, headPitch: 10, headRoll: -10, armR: -60, armOutR: 20, elbowR: 110, armTwistR: -40, kneeL: 15, kneeR: 15, hipsY: -0.03, torsoPitch: 10 }, 'out'], [0.75, { headTurn: -30 }], [1, 'rest']));
re('flinch', 'Flinch', 'A quick flinch: ducks the head and throws an arm up to shield the face.', ['flinch', 'protect', 'scared', 'dodge'],
  0.8, false, seq([0, 'rest'], [0.15, { armR: -100, armOutR: 15, elbowR: 110, armTwistR: -50, headPitch: 20, headTurn: 20, torsoPitch: 12, ...squat(25), legR: 12 }, 'out'], [0.55, {}], [1, 'rest']));
re('hot-touch', 'Ouch, hot!', 'Touches something hot, yanks the hand back and shakes it, blowing on it.', ['hot', 'burn', 'ouch', 'funny'],
  1.8, false, seq(
    [0, 'rest'],
    [0.15, { armR: -70, elbowR: 30, armOutR: 10 }],
    [0.25, { armR: -30, elbowR: 120, armOutR: 30, torsoPitch: -8, headPitch: -10, hipsY: 0.02 }, 'out'],
    [0.35, { armOutR: 50 }], [0.42, { armOutR: 20 }], [0.49, { armOutR: 50 }], [0.56, { armOutR: 20 }],
    [0.7, { armR: -60, armOutR: 10, elbowR: 140, headPitch: 10, torsoPitch: 6 }],
    [1, 'rest'],
  ));
re('electrocuted', 'Electrocuted', 'Stiff as a board, arms out and shaking wildly from an electric shock.', ['shock', 'electric', 'zap', 'cartoon', 'loop'],
  0.8, true, K([0, { armOutL: 60, armOutR: 60, armL: -30, armR: -30, elbowL: 20, elbowR: 20, legOutL: 15, legOutR: 15, headPitch: -15, footL: -15, footR: -15, hipsY: 0.02 }]),
  { waves: [wv('armOutL', 10, 16), wv('armOutR', 10, 16, 0.5), wv('torsoRoll', 5, 14), wv('headRoll', 8, 18), wv('hipsY', 0.02, 16), wv('kneeL', 6, 15, 0.25, true), wv('kneeR', 6, 15, 0.75, true)] });
re('relief', 'Sigh of relief', 'Shoulders drop, a hand to the chest and a big relieved breath out.', ['relief', 'phew', 'calm', 'safe'],
  2, false, seq([0, 'rest'], [0.25, { torsoPitch: -8, headPitch: -15, armR: 7, armOutR: -20, elbowR: 117, armTwistR: -55 }], [0.6, { torsoPitch: 12, headPitch: 15, kneeL: 8, kneeR: 8 }, 'in'], [1, 'rest']));
re('jaw-drop', 'Jaw drop', 'Freezes with the arms hanging and leans forward, stunned at what it sees.', ['stunned', 'amazed', 'speechless', 'wow'],
  2, false, seq([0, 'rest'], [0.2, { torsoPitch: 14, hipsPitch: 4, headPitch: -10, armL: -8, armR: -8, armOutL: 0, armOutR: 0, elbowL: 0, elbowR: 0, kneeL: 5, kneeR: 5 }], [0.8, { torsoPitch: 18 }], [1, 'rest']));
re('panic', 'Panic', 'Runs on the spot in a frenzy, hands waving over its head, looking every way.', ['panic', 'scared', 'chaos', 'funny', 'loop'],
  0.6, true, K([0, { armL: -150, armR: -150, armOutL: 30, armOutR: 30, elbowL: 40, elbowR: 40, legL: -30, legR: -30, kneeL: 40, kneeR: 40, hipsY: -0.02 }]),
  { waves: [wv('legL', 30, 1, 0.75), wv('legR', 30, 1, 0.25), wv('kneeL', 30, 1, 0.25), wv('kneeR', 30, 1, 0.75), wv('armL', 25, 2), wv('armR', 25, 2, 0.5), wv('headTurn', 40, 1), wv('hipsY', 0.03, 1, 0, true)] });
re('look-back', 'Startled look back', 'Hears something behind, twists to look back over the shoulder, then turns forward again.', ['look back', 'suspicious', 'alert', 'behind'],
  1.8, false, seq([0, 'rest'], [0.2, { torsoTurn: 45, hipsTurn: 15, headTurn: 70, headPitch: -5, armOutL: 15, armOutR: 15, kneeL: 10, kneeR: 10 }, 'out'], [0.6, { headTurn: 65 }], [1, 'rest']));
re('stub-toe', 'Stubbed toe', 'Hops on one foot clutching the other, wincing.', ['ouch', 'hurt', 'hop', 'funny', 'toe'],
  1.6, true, K([0, { legR: -60, kneeR: 90, armL: -30, armR: -55, armOutL: 50, armOutR: 15, elbowL: 30, elbowR: 30, torsoPitch: 20, headPitch: 15, hipsX: 0.04, hipsY: -0.02 }]),
  { waves: [wv('hipsY', 0.07, 2, 0, true), wv('kneeL', 15, 2, 0.25, true), wv('hipsTurn', 20, 1), wv('torsoRoll', 5, 2)] });
re('stinky', 'Something stinks', 'Pinches the nose, leans away and waves the smell off with the other hand.', ['smell', 'stinky', 'gross', 'funny'],
  2, false, seq(
    [0, 'rest'],
    [0.2, { armL: -60, armOutL: -10, elbowL: 135, armTwistL: -36, torsoPitch: -10, torsoTurn: 15, headTurn: 20, headPitch: -5, hipsX: 0.03 }],
    [0.3, { armR: -60, armOutR: 40, elbowR: 70, armTwistR: 60 }], [0.4, { armOutR: 15 }], [0.5, { armOutR: 40 }], [0.6, { armOutR: 15 }], [0.7, { armOutR: 40 }],
    [1, 'rest'],
  ));
re('windy', 'Blown by wind', 'Leans hard into a strong wind, an arm shielding the face, struggling to stay put.', ['wind', 'storm', 'weather', 'struggle', 'loop'],
  1.5, true, K([0, { torsoPitch: 30, hipsPitch: 5, legL: -25, kneeL: 30, legR: 20, kneeR: 15, armR: -95, armOutR: 10, elbowR: 110, armTwistR: -40, armL: 20, armOutL: 30, elbowL: 30, headPitch: 15, hipsY: -0.06 }]),
  { waves: [wv('torsoPitch', 4, 3), wv('armOutL', 10, 3), wv('hipsX', 0.01, 5), wv('headTurn', 5, 2)] });
re('double-take', 'Double take', 'Glances, looks away, then snaps back for a second look: wait, what?', ['double take', 'surprised', 'funny', 'what'],
  1.8, false, seq(
    [0, 'rest'],
    [0.15, { headTurn: 40 }], [0.3, { headTurn: 0 }],
    [0.42, { headTurn: 45, torsoTurn: 15, torsoPitch: -8, headPitch: -8, armOutL: 25, armOutR: 25, hipsY: 0.01 }, 'back'],
    [0.75, { headTurn: 42 }],
    [1, 'rest'],
  ));

// ---------------------------------------------------------------------------- Swim & fly
const strokeL = (a: number, o: number, e: number): Pose => ({ armL: a, armOutL: o, elbowL: e });
const strokeR = (a: number, o: number, e: number): Pose => ({ armR: a, armOutR: o, elbowR: e });
const swimBody: Pose = { hipsPitch: 85, hipsY: -0.6, legOutL: 3, legOutR: 3, footL: -40, footR: -40, headPitch: -15 };
const crawlA = [-175, 12, 10], crawlB = [-100, 0, 45], crawlC = [15, 6, 10], crawlD = [-60, 95, 95];
const ph = [crawlA, crawlB, crawlC, crawlD];
sw('swim-crawl', 'Front crawl', 'Freestyle: arms windmill over the water one after the other, legs flutter, the head turns to breathe.', ['swim', 'freestyle', 'crawl', 'water', 'locomotion'],
  1.4, true, cycle([0, 1, 2, 3].map((i) => ({ ...swimBody, ...strokeL(...(ph[i] as [number, number, number])), ...strokeR(...(ph[(i + 2) % 4] as [number, number, number])) }))),
  { waves: [wv('legL', 14, 3), wv('legR', 14, 3, 0.5), wv('hipsRoll', 12, 1, 0.1), wv('headTurn', 35, 1, 0.6, false)], speed: 1.2 });
sw('swim-breast', 'Breaststroke', 'Arms sweep out and back from a forward glide while the legs frog-kick, head lifting to breathe.', ['swim', 'breaststroke', 'water', 'locomotion'],
  1.6, true, cycle([
    { ...swimBody, ...strokeL(-170, 15, 5), ...strokeR(-170, 15, 5), legL: 0, legR: 0, kneeL: 0, kneeR: 0, headPitch: -5 },
    { ...swimBody, ...strokeL(-120, 60, 40), ...strokeR(-120, 60, 40), legL: 0, legR: 0, kneeL: 10, kneeR: 10, headPitch: -40, hipsPitch: 70 },
    { ...swimBody, ...strokeL(-80, 10, 130), ...strokeR(-80, 10, 130), legL: -40, legR: -40, legOutL: 30, legOutR: 30, kneeL: 120, kneeR: 120, headPitch: -30, hipsPitch: 75 },
    { ...swimBody, ...strokeL(-150, 10, 50), ...strokeR(-150, 10, 50), legL: 0, legR: 0, legOutL: 25, legOutR: 25, kneeL: 20, kneeR: 20, headPitch: -10 },
  ]), { speed: 0.8 });
const backBody: Pose = { hipsPitch: -85, hipsY: -0.6, footL: -40, footR: -40, headPitch: 15 };
const bA = [-175, 15, 0], bB = [-80, 90, 20], bC = [10, 10, 0], bD = [-90, 0, 0];
const bph = [bA, bB, bC, bD];
sw('swim-back', 'Backstroke', 'Floats on the back, straight arms wheeling over the head in turn, legs fluttering.', ['swim', 'backstroke', 'water', 'locomotion'],
  1.6, true, cycle([0, 1, 2, 3].map((i) => ({ ...backBody, ...strokeL(...(bph[i] as [number, number, number])), ...strokeR(...(bph[(i + 2) % 4] as [number, number, number])) }))),
  { waves: [wv('legL', 12, 3), wv('legR', 12, 3, 0.5), wv('hipsRoll', 10, 1, 0.1)], speed: 1.0 });
sw('swim-dog-paddle', 'Doggy paddle', 'Head up out of the water, paddling small quick circles with the hands and kicking.', ['swim', 'paddle', 'water', 'kid', 'locomotion'],
  0.8, true, K([0, { hipsPitch: 45, hipsY: -0.5, armL: -90, armR: -90, armOutL: 10, armOutR: 10, elbowL: 70, elbowR: 70, legL: 10, legR: 10, kneeL: 40, kneeR: 40, headPitch: -40 }]),
  { waves: [wv('armL', 25, 2), wv('armR', 25, 2, 0.5), wv('elbowL', 25, 2, 0.25), wv('elbowR', 25, 2, 0.75), wv('kneeL', 25, 2), wv('kneeR', 25, 2, 0.5)], speed: 0.6 });
sw('tread-water', 'Tread water', 'Upright in deep water, hands sculling at the sides and legs pedalling to stay afloat.', ['swim', 'tread', 'water', 'float', 'loop'],
  1.4, true, K([0, { hipsY: -0.55, armOutL: 50, armOutR: 50, armL: -20, armR: -20, elbowL: 40, elbowR: 40, legL: -30, legR: -30, kneeL: 70, kneeR: 70, legOutL: 15, legOutR: 15, headPitch: -5 }]),
  { waves: [wv('armOutL', 15, 2), wv('armOutR', 15, 2), wv('armTwistL', 30, 2, 0.25), wv('armTwistR', 30, 2, 0.25), wv('legL', 15, 2), wv('legR', 15, 2, 0.5), wv('kneeL', 20, 2, 0.25), wv('kneeR', 20, 2, 0.75), wv('hipsY', 0.02, 2)] });
sw('float-back', 'Float on back', 'Lies back on the water like a starfish, arms and legs spread, bobbing gently.', ['swim', 'float', 'relax', 'pool', 'loop'],
  4, true, K([0, { ...backBody, armOutL: 100, armOutR: 100, legOutL: 20, legOutR: 20, footL: -10, footR: -10, headPitch: 5 }]),
  { waves: [wv('hipsY', 0.02, 1), wv('hipsRoll', 3, 1, 0.3), wv('armOutL', 4, 1)] });
sw('dive-water', 'Dive in', 'Arms over the head at the edge, bends and springs forward into a clean dive.', ['dive', 'swim', 'pool', 'jump'],
  1.4, false, seq(
    [0, 'rest'],
    [0.25, { ...armsUp, armOutL: 5, armOutR: 5, elbowL: 0, elbowR: 0, headPitch: 15 }],
    [0.45, { ...squat(70), torsoPitch: 60, armL: -100, armR: -100, headPitch: 20 }],
    [0.65, { hipsY: 0.2, hipsPitch: 55, legL: 10, legR: 10, kneeL: 0, kneeR: 0, footL: -40, footR: -40, torsoPitch: 0, armL: -175, armR: -175, armOutL: 3, armOutR: 3, headPitch: 15 }, 'out'],
    [1, { hipsY: -0.3, hipsPitch: 100 }, 'in'],
  ));
sw('swim-underwater', 'Underwater glide', 'Glides under water: arms sweep from overhead down to the sides as the legs frog-kick.', ['swim', 'underwater', 'dive', 'water', 'locomotion'],
  2, true, cycle([
    { hipsPitch: 88, hipsY: -0.6, ...strokeL(-175, 5, 0), ...strokeR(-175, 5, 0), legL: 0, legR: 0, kneeL: 0, kneeR: 0, footL: -40, footR: -40, headPitch: -10 },
    { hipsPitch: 88, hipsY: -0.6, ...strokeL(-90, 80, 20), ...strokeR(-90, 80, 20), legL: -30, legR: -30, legOutL: 25, legOutR: 25, kneeL: 100, kneeR: 100, footL: 10, footR: 10, headPitch: -10 },
    { hipsPitch: 88, hipsY: -0.6, ...strokeL(10, 10, 0), ...strokeR(10, 10, 0), legL: 0, legR: 0, kneeL: 0, kneeR: 0, footL: -40, footR: -40, headPitch: -10 },
  ]), { speed: 0.9 });
sw('fly-flap', 'Flap and fly', 'Flaps the arms like big wings, body tilted forward, legs trailing.', ['fly', 'bird', 'wings', 'flap', 'loop'],
  0.8, true, K([0, { hipsPitch: 35, armOutL: 85, armOutR: 85, armL: 10, armR: 10, elbowL: 15, elbowR: 15, legL: 10, legR: 10, kneeL: 20, kneeR: 20, footL: -30, footR: -30, headPitch: -25 }]),
  { waves: [wv('armOutL', 45, 1), wv('armOutR', 45, 1), wv('elbowL', 15, 1, 0.25), wv('elbowR', 15, 1, 0.25), wv('hipsY', -0.05, 1), wv('torsoPitch', 5, 1)] });
sw('fly-hero', 'Superhero flight', 'Flies flat out with the right fist punched forward, left arm at the side, legs together.', ['fly', 'superhero', 'hero', 'air', 'loop'],
  2, true, K([0, { hipsPitch: 80, armR: -175, armOutR: 5, elbowR: 0, armL: 15, armOutL: 8, elbowL: 5, legL: 0, legR: 0, kneeL: 0, kneeR: 25, footL: -40, footR: -40, headPitch: -40 }]),
  { waves: [wv('hipsRoll', 3, 1), wv('hipsY', 0.02, 1, 0.25), wv('kneeR', 5, 1)], speed: 12 });
sw('fly-glide', 'Glide', 'Soars with arms spread like wings, banking gently from side to side.', ['fly', 'glide', 'wingsuit', 'soar', 'loop'],
  3, true, K([0, { hipsPitch: 75, ...armsT, armL: 10, armR: 10, legOutL: 12, legOutR: 12, footL: -40, footR: -40, headPitch: -35 }]),
  { waves: [wv('hipsRoll', 12, 1), wv('torsoRoll', 5, 1, 0.1), wv('armOutL', 5, 1), wv('armOutR', -5, 1)], speed: 8 });
sw('fly-hover', 'Hover', 'Hangs in the air upright, legs dangling, arms out for balance, bobbing slightly.', ['fly', 'hover', 'jetpack', 'float', 'loop'],
  2, true, K([0, { armOutL: 40, armOutR: 40, elbowL: 30, elbowR: 30, legL: -10, legR: 5, kneeL: 20, kneeR: 30, footL: -30, footR: -30 }]),
  { waves: [wv('hipsY', 0.04, 1), wv('legL', 5, 1, 0.2), wv('legR', 5, 1, 0.4), wv('armOutL', 5, 1), wv('armOutR', 5, 1, 0.5)] });
sw('fly-takeoff', 'Take off', 'Crouches, then launches straight up with a fist to the sky, tipping into flight.', ['fly', 'take off', 'superhero', 'launch'],
  1.2, false, seq(
    [0, 'rest'],
    [0.3, { ...squat(80), armR: 20, armL: 20, torsoPitch: 30, headPitch: -20 }],
    [0.55, { hipsY: 0.6, legL: 0, legR: 0, kneeL: 0, kneeR: 20, footL: -40, footR: -40, torsoPitch: 0, armR: -178, armOutR: 5, elbowR: 0, armL: 15, armOutL: 8, headPitch: -30 }, 'out'],
    [1, { hipsY: 0.5, hipsPitch: 60, headPitch: -40 }],
  ));
sw('fly-land', 'Flying landing', 'Swings upright out of flight, legs reaching down, and touches down in a crouch.', ['fly', 'land', 'superhero'],
  1.2, false, seq(
    [0, { hipsPitch: 70, armR: -170, armL: 15, armOutL: 8, legL: 0, legR: 0, kneeR: 20, footL: -40, footR: -40, headPitch: -35, hipsY: 0.4 }],
    [0.4, { hipsPitch: -5, armR: -90, armOutR: 50, armL: -60, armOutL: 50, legL: -20, legR: -10, kneeL: 30, kneeR: 30, footL: -10, footR: -10, headPitch: 0, hipsY: 0.2 }],
    [0.6, { ...squat(70), hipsPitch: 0, armR: -40, armL: -40, torsoPitch: 20 }, 'in'],
    [1, 'rest'],
  ));

// ------------------------------------------------------------------------------- Vehicles
ve('drive', 'Drive car', 'Seated with both hands on the steering wheel, turning it a little left and right.', ['drive', 'car', 'steer', 'sit', 'loop'],
  4, true, K([0, { ...sitChair, legL: -70, legR: -70, kneeL: 60, kneeR: 60, hipsPitch: -10, armL: -60, armR: -60, armOutL: 20, armOutR: 20, elbowL: 60, elbowR: 60, headPitch: -2 }]),
  { waves: [wv('armL', 6, 1), wv('armR', -6, 1), wv('armOutL', 5, 1), wv('armOutR', -5, 1), wv('torsoRoll', 3, 1), wv('headTurn', 8, 1, 0.1)] });
ve('ride-bike', 'Ride bicycle', 'Leans forward to the handlebars and pedals round, knees pumping.', ['bike', 'bicycle', 'cycle', 'pedal', 'loop'],
  1, true, K([0, { hipsY: -0.2, legL: -55, legR: -55, kneeL: 75, kneeR: 75, torsoPitch: 35, armL: -60, armR: -60, armOutL: 15, armOutR: 15, elbowL: 25, elbowR: 25, headPitch: -30 }]),
  { waves: [wv('legL', 25, 1), wv('legR', 25, 1, 0.5), wv('kneeL', 30, 1, 0.25), wv('kneeR', 30, 1, 0.75), wv('footL', 12, 1, 0.5), wv('footR', 12, 1), wv('hipsRoll', 2, 1)], speed: 5 });
ve('ride-horse', 'Ride horse', 'Sits astride a galloping horse, rising and falling with the stride, reins in hand.', ['horse', 'ride', 'gallop', 'cowboy', 'loop'],
  0.6, true, K([0, { hipsY: -0.3, legL: -40, legR: -40, legOutL: 30, legOutR: 30, kneeL: 75, kneeR: 75, footL: 15, footR: 15, torsoPitch: 15, armL: -50, armR: -50, armOutL: 5, armOutR: 5, elbowL: 80, elbowR: 80, headPitch: -10 }]),
  { waves: [wv('hipsY', 0.06, 1), wv('torsoPitch', 6, 1, 0.2), wv('headPitch', -4, 1, 0.3), wv('armL', 8, 1, 0.2), wv('armR', 8, 1, 0.2)], speed: 8 });
ve('skateboard-push', 'Skateboard push', 'Left foot on the board, pushes off the ground with the right foot.', ['skateboard', 'skate', 'push', 'loop'],
  1.2, true, cycle([
    { kneeL: 30, legL: -15, legR: 30, kneeR: 10, footR: -15, torsoPitch: 15, hipsY: -0.08, armL: -30, armR: 25, armOutL: 25, armOutR: 15, elbowL: 30, elbowR: 30, hipsTurn: -10 },
    { kneeL: 35, legL: -10, legR: -30, kneeR: 50, footR: 10, torsoPitch: 12, hipsY: -0.1, armL: 0, armR: -20, armOutL: 25, armOutR: 15, elbowL: 30, elbowR: 30, hipsTurn: -10 },
  ]), { speed: 3 });
const boardStance: Pose = { hipsTurn: -75, headTurn: 70, legOutL: 22, legOutR: 22, kneeL: 25, kneeR: 25, hipsY: -0.08, armOutL: 40, armOutR: 40, elbowL: 25, elbowR: 25, torsoPitch: 10 };
ve('skateboard-ride', 'Skateboard cruise', 'Rides the board side-on with knees bent, arms loose, carving gently.', ['skateboard', 'skate', 'ride', 'cruise', 'loop'],
  3, true, K([0, boardStance]), { waves: [wv('hipsRoll', 6, 1), wv('torsoRoll', -3, 1), wv('armOutL', 6, 1), wv('armOutR', -6, 1)], speed: 4 });
ve('surf', 'Surf', 'Low wide surf stance, arms out for balance, riding up and down the wave.', ['surf', 'wave', 'board', 'beach', 'loop'],
  2.4, true, K([0, { ...boardStance, legOutL: 28, legOutR: 28, kneeL: 45, kneeR: 45, hipsY: -0.15, armOutL: 70, armOutR: 60, armL: -20, armR: 10, torsoPitch: 18 }]),
  { waves: [wv('hipsY', 0.05, 1), wv('kneeL', -10, 1), wv('kneeR', -10, 1), wv('hipsRoll', 8, 1, 0.25), wv('armOutL', 10, 1, 0.1), wv('armOutR', -10, 1, 0.1)], speed: 5 });
ve('ride-motorbike', 'Ride motorbike', 'Crouched over the tank gripping the handlebars, leaning into the corners.', ['motorbike', 'motorcycle', 'ride', 'race', 'loop'],
  3, true, K([0, { hipsY: -0.3, legL: -60, legR: -60, kneeL: 100, kneeR: 100, legOutL: 15, legOutR: 15, torsoPitch: 45, armL: -70, armR: -70, armOutL: 20, armOutR: 20, elbowL: 50, elbowR: 50, headPitch: -40 }]),
  { waves: [wv('hipsRoll', 10, 1), wv('torsoRoll', 5, 1), wv('headRoll', -6, 1)], speed: 15 });
ve('kayak', 'Paddle kayak', 'Sits with legs out and dips a double paddle left and right, twisting the chest.', ['kayak', 'canoe', 'paddle', 'water', 'loop'],
  1.4, true, K([0, { ...sitFloor, armL: -75, armR: -75, armOutL: 15, armOutR: 15, elbowL: 50, elbowR: 50, torsoPitch: 15 }]),
  { waves: [wv('torsoTurn', 30, 1), wv('armL', 20, 1, 0.25), wv('armR', 20, 1, 0.75), wv('torsoRoll', 6, 1, 0.25)], speed: 2 });
ve('row-boat', 'Row boat', 'Seated, reaches forward with both oars, then leans back pulling them to the chest.', ['row', 'boat', 'oar', 'water', 'loop'],
  2, true, [
    { t: 0, pose: { ...sitKneesUp, torsoPitch: 40, armL: -85, armR: -85, armOutL: 10, armOutR: 10, elbowL: 5, elbowR: 5, headPitch: -20 } },
    { t: 0.45, pose: { ...sitFloor, legL: -88, legR: -88, kneeL: 10, kneeR: 10, torsoPitch: -18, armL: -40, armR: -40, armOutL: 25, armOutR: 25, elbowL: 120, elbowR: 120, headPitch: 10 }, ease: 'out' },
    { t: 1, pose: { ...sitKneesUp, torsoPitch: 40, armL: -85, armR: -85, armOutL: 10, armOutR: 10, elbowL: 5, elbowR: 5, headPitch: -20 } },
  ], { speed: 2.5 });
ve('scooter', 'Kick scooter', 'Hands on the handlebar, one foot on the deck, kicking the ground with the other.', ['scooter', 'kick', 'ride', 'kid', 'loop'],
  1.0, true, cycle([
    { armL: -60, armR: -60, armOutL: 15, armOutR: 15, elbowL: 30, elbowR: 30, torsoPitch: 12, kneeL: 20, legR: 30, kneeR: 10, footR: -20, hipsY: -0.05 },
    { armL: -60, armR: -60, armOutL: 15, armOutR: 15, elbowL: 30, elbowR: 30, torsoPitch: 10, kneeL: 25, legR: -25, kneeR: 45, footR: 10, hipsY: -0.07 },
  ]), { speed: 3 });

// ---------------------------------------------------------------------------------- Poses
po('pose-hero', 'Hero pose', 'Hands on hips, chest out, chin up, feet planted wide: the classic hero stance.', ['pose', 'hero', 'menu', 'proud'],
  3, true, K([0, { ...handsOnHips, legOutL: 16, legOutR: 16, hipsY: -0.03, torsoPitch: -8, headPitch: -12, headTurn: 12 }]), { waves: breath(1) });
po('pose-victory', 'Victory pose', 'One fist raised high, the other at the waist, standing tall: winner!', ['pose', 'victory', 'win', 'results'],
  3, true, K([0, { armR: -175, armOutR: 12, elbowR: 5, armL: 10, armOutL: 40, elbowL: 100, armTwistL: -60, legOutL: 10, legOutR: 10, torsoPitch: -5, headPitch: -15 }]), { waves: breath(1) });
po('pose-cool', 'Cool pose', 'Arms crossed, weight on one leg, head tilted with a confident smirk.', ['pose', 'cool', 'menu', 'attitude'],
  3, true, K([0, { ...armsCrossed, hipsX: 0.04, hipsRoll: 3, kneeR: 15, legOutR: 8, legR: -5, headRoll: 10, headTurn: -15, torsoTurn: 10 }]), { waves: breath(1) });
po('pose-model', 'Model pose', 'Hip out to one side, one hand on the hip, the other relaxed, chin angled.', ['pose', 'model', 'fashion', 'photo'],
  3, true, K([0, { hipsX: 0.06, hipsRoll: 7, torsoRoll: -6, legL: -8, legOutL: -6, kneeL: 20, footL: -15, armOutL: 50, armL: 15, elbowL: 115, armTwistL: -70, armOutR: 10, elbowR: 15, headRoll: -10, headTurn: 15 }]), { waves: breath(1) });
po('pose-ninja', 'Ninja pose', 'Low wide crouch with one hand forward in a blade and the other drawn back.', ['pose', 'ninja', 'martial arts', 'menu'],
  3, true, K([0, { ...squat(70), legOutL: 25, legOutR: 25, hipsTurn: -20, torsoPitch: 12, armL: -85, armOutL: 10, elbowL: 20, armTwistL: -80, armR: -20, armOutR: 30, elbowR: 110, headPitch: -15 }]), { waves: breath(1) });
po('pose-defeated', 'Defeated pose', 'Down on both knees, head bowed, arms hanging: game over.', ['pose', 'defeat', 'game over', 'results', 'sad'],
  3, true, K([0, { ...kneelBoth, torsoPitch: 20, headPitch: 35, armL: -10, armR: -10, armOutL: 3, armOutR: 3, elbowL: 10, elbowR: 10 }]), { waves: breath(1, 0.7) });
po('pose-point', 'Heroic point', 'Points boldly ahead and up with a foot forward: onward!', ['pose', 'point', 'onward', 'hero', 'menu'],
  3, true, K([0, { armR: -125, armOutR: 15, elbowR: 0, armL: 10, armOutL: 40, elbowL: 100, armTwistL: -60, legL: -25, kneeL: 25, legR: 10, torsoPitch: -4, headPitch: -15 }]), { waves: breath(1) });
po('pose-thinker', 'Thinker pose', 'Sits hunched forward with the chin resting on a fist, deep in thought.', ['pose', 'think', 'sit', 'statue'],
  3, true, K([0, { ...sitChair, torsoPitch: 35, armR: -20, armOutR: 5, elbowR: 150, armTwistR: -30, armL: -20, armOutL: 10, elbowL: 80, headPitch: 15 }]), { waves: breath(1, 0.6) });
po('pose-t', 'T-pose', 'Stands straight with arms held out level: for checking a character rig.', ['pose', 't-pose', 'rig', 'test'],
  2, true, K([0, { ...armsT }]));
