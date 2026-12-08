/** Idle clips: standing still with life in it, plus short fidgets that start and end at rest. */
import type { AnimClip } from './clip';
import { armsCrossed, armsT, breath, cycle, guard, handMouthR, handsBehind, handsOnHips, handsPockets, K, maker, mirror, ready, relax, seq, squat, wide, wv } from './library-kit';

export const IDLE_CLIPS: AnimClip[] = [];
const c = maker('Idle', IDLE_CLIPS);

c('idle-breathe', 'Breathing idle', 'Stands relaxed and breathes slowly; the everyday default idle.', ['calm', 'default', 'loop'],
  4, true, K([0, relax]), { waves: [...breath(1, 1.3), wv('hipsX', 0.006, 1), wv('headTurn', 2, 1, 0.3)] });

c('idle-look-around', 'Look around', 'Turns the head and chest to look left, then right, then forward again.', ['curious', 'search', 'loop'],
  6, true, seq(
    [0, { ...relax, headTurn: 0, torsoTurn: 0, headPitch: 0 }],
    [0.15, { headTurn: 50, torsoTurn: 10, headPitch: -5 }],
    [0.35, { headTurn: 46 }],
    [0.55, { headTurn: -52, torsoTurn: -11, headPitch: -2 }],
    [0.75, { headTurn: -47 }],
    [0.9, { headTurn: 0, torsoTurn: 0, headPitch: 0 }],
  ), { waves: breath(2) });

c('idle-bored', 'Bored idle', 'Leans on one leg, sighs and lets the head roll; waiting with nothing to do.', ['bored', 'waiting', 'sigh'],
  6, true, seq(
    [0, { ...relax, hipsX: -0.04, hipsRoll: -3, legOutL: 6, kneeL: 12, headRoll: -6, torsoPitch: 2 }],
    [0.3, { torsoPitch: -4, headPitch: -12, armOutL: 9, armOutR: 9 }],
    [0.45, { torsoPitch: 9, headPitch: 14, headRoll: 10, armOutL: 3, armOutR: 3 }, 'out'],
    [0.75, { torsoPitch: 4, headPitch: 6, headRoll: 4 }],
  ), { waves: [wv('headTurn', 6, 1, 0.2)] });

c('idle-impatient-tap', 'Impatient foot tap', 'Arms folded, taps the right foot and glances aside; hurry up!', ['impatient', 'waiting', 'tap'],
  2, true, seq(
    [0, { ...armsCrossed, hipsX: 0.03, hipsRoll: 2, kneeR: 8, legOutR: 6, headTurn: 0, headPitch: 4 }],
    [0.4, { headTurn: 25, headRoll: 6 }],
    [0.7, { headTurn: 0, headRoll: 0 }],
  ), { waves: [wv('footR', 22, 4, 0, true), wv('kneeR', 4, 4, 0, true)] });

c('idle-stretch', 'Big stretch', 'Reaches both arms high, rises on the toes and leans side to side, then relaxes.', ['stretch', 'wake', 'fidget'],
  3.4, false, seq(
    [0, 'rest'],
    [0.25, { armL: -172, armR: -172, armOutL: 10, armOutR: 10, torsoPitch: -12, headPitch: -18, footL: -18, footR: -18, hipsY: 0.04 }, 'out'],
    [0.45, { torsoRoll: 12, armOutR: 22, armOutL: 2 }],
    [0.65, { torsoRoll: -12, armOutR: 2, armOutL: 22 }],
    [0.8, { torsoRoll: 0, armOutL: 10, armOutR: 10 }],
    [1, 'rest'],
  ));

c('idle-yawn', 'Yawn', 'Tips the head back and covers a big yawn with the right hand.', ['tired', 'sleepy', 'fidget'],
  3, false, seq(
    [0, 'rest'],
    [0.2, { headPitch: -22, torsoPitch: -6, ...handMouthR, armOutL: 25, elbowL: 30 }],
    [0.55, { headPitch: -26, torsoPitch: -9, armOutL: 45, elbowL: 50, armL: 10 }],
    [0.75, { headPitch: 6, torsoPitch: 3, armR: 0, elbowR: 15, armOutR: 6, armTwistR: 0, armOutL: 6, elbowL: 10, armL: 0 }],
    [1, 'rest'],
  ));

c('idle-shiver', 'Shiver', 'Hugs itself and shakes from the cold.', ['cold', 'freezing', 'shake'],
  1.2, true, K([0, { ...armsCrossed, armL: -30, armR: -30, elbowL: 85, elbowR: 85, headPitch: 14, torsoPitch: 8, legOutL: -4, legOutR: -4, kneeL: 8, kneeR: 8, hipsY: -0.01 }]),
  { waves: [wv('torsoTurn', 3, 8), wv('hipsX', 0.006, 8, 0.25), wv('headRoll', 2, 6), wv('armOutL', 2, 10), wv('armOutR', 2, 10, 0.5)] });

c('idle-guard', 'Fighting stance', 'Fists up, bouncing lightly on the toes, ready to fight.', ['fight', 'boxing', 'ready'],
  1, true, K([0, guard]), { waves: [wv('hipsY', 0.025, 1, 0, true), wv('kneeL', -6, 1, 0, true), wv('kneeR', -6, 1, 0, true), wv('armL', 4, 1), wv('armR', 4, 1, 0.5), wv('torsoTurn', 3, 1)] });

c('idle-proud', 'Proud stance', 'Hands on hips, chest out and chin up.', ['proud', 'confident', 'hero'],
  4, true, K([0, { ...handsOnHips, ...wide, torsoPitch: -7, headPitch: -10 }]), { waves: breath(1, 1.6) });

c('idle-shy', 'Shy idle', 'Head down and tilted, hands together in front, twisting a little.', ['shy', 'timid', 'cute'],
  4, true, K([0, { armL: -18, armR: -18, armOutL: -12, armOutR: -12, elbowL: 45, elbowR: 45, armTwistL: -30, armTwistR: -30, headPitch: 24, headTurn: -10, headRoll: 9, kneeL: 15, legOutL: -6, legL: -4 }]),
  { waves: [wv('torsoTurn', 6, 1), wv('hipsTurn', 4, 1), wv('legOutL', 3, 2), wv('headRoll', 3, 1, 0.25)] });

const shiftA = { ...relax, hipsX: 0.04, hipsRoll: 3, kneeR: 10, legOutR: 4, torsoRoll: -2, headRoll: 2 };
c('idle-weight-shift', 'Weight shift', 'Slowly moves its weight from one leg to the other.', ['calm', 'shift', 'loop'],
  5, true, cycle([shiftA, mirror(shiftA)]), { waves: breath(2) });

c('idle-heel-rock', 'Rock on heels', 'Hands behind the back, rocks up on the toes and back on the heels.', ['patient', 'whistle', 'waiting'],
  2.4, true, cycle([
    { ...handsBehind, footL: -16, footR: -16, hipsY: 0.035, headPitch: -4 },
    { ...handsBehind, footL: 12, footR: 12, hipsPitch: -3, headPitch: 2 },
  ]), { waves: [wv('headTurn', 5, 1)] });

c('idle-arms-crossed', 'Arms crossed', 'Stands with arms folded and weight on one leg, mildly unimpressed.', ['waiting', 'skeptical', 'cool'],
  4, true, K([0, { ...armsCrossed, hipsX: -0.03, hipsRoll: -2, kneeL: 10, legOutL: 6, headRoll: -5, headPitch: -3 }]),
  { waves: [...breath(1), wv('headTurn', 4, 1, 0.3)] });

c('idle-tired', 'Tired idle', 'Slouched with heavy shoulders and slow, deep breaths.', ['tired', 'exhausted', 'slouch'],
  3, true, K([0, { torsoPitch: 18, headPitch: 18, armL: -6, armR: -6, armOutL: 2, armOutR: 2, elbowL: 8, elbowR: 8, kneeL: 10, kneeR: 8, hipsY: -0.02 }]),
  { waves: [wv('torsoPitch', -4, 1), wv('armOutL', 2, 1), wv('armOutR', 2, 1), wv('headPitch', 3, 1, 0.1)] });

c('idle-happy-bounce', 'Happy bounce', 'Bounces on the toes with a tilting head, eager and cheerful.', ['happy', 'excited', 'cute'],
  0.8, true, cycle([
    { ...squat(16), ...relax, armOutL: 12, armOutR: 12, elbowL: 30, elbowR: 30 },
    { hipsY: 0.03, footL: -16, footR: -16, ...relax, armOutL: 18, armOutR: 18, elbowL: 40, elbowR: 40 },
  ]), { waves: [wv('headRoll', 8, 1), wv('torsoRoll', 3, 1)] });

c('idle-nervous', 'Nervous idle', 'Wrings its hands and glances around quickly.', ['nervous', 'anxious', 'worried'],
  3, true, seq(
    [0, { armL: -10, armR: -10, armOutL: -17, armOutR: -17, elbowL: 95, elbowR: 95, armTwistL: -35, armTwistR: -35, headTurn: 0, headPitch: 8, kneeL: 6, kneeR: 6 }],
    [0.15, { headTurn: 32 }, 'out'], [0.3, { headTurn: 28 }],
    [0.42, { headTurn: -30 }, 'out'], [0.6, { headTurn: -26 }],
    [0.75, { headTurn: 0 }],
  ), { waves: [wv('elbowL', 8, 6), wv('elbowR', 8, 6, 0.5), wv('hipsX', 0.012, 2), wv('torsoTurn', 3, 3)] });

c('idle-alert', 'Alert idle', 'Knees soft and hands ready, scanning left and right for danger.', ['alert', 'ready', 'guard'],
  4, true, seq(
    [0, { ...ready(22), armL: -18, armR: -18, armOutL: 16, armOutR: 16, elbowL: 40, elbowR: 40, headTurn: 0 }],
    [0.12, { headTurn: 40, torsoTurn: 8 }, 'out'], [0.38, { headTurn: 38 }],
    [0.5, { headTurn: -40, torsoTurn: -8 }, 'out'], [0.76, { headTurn: -38 }],
    [0.88, { headTurn: 0, torsoTurn: 0 }],
  ), { waves: breath(2) });

c('idle-sneaky', 'Sneaky crouch idle', 'Crouched low with hands up, peeking around slowly.', ['sneak', 'stealth', 'crouch'],
  4, true, seq(
    [0, { ...squat(60), torsoPitch: 24, armL: -40, armR: -35, elbowL: 95, elbowR: 100, armOutL: 12, armOutR: 12, headPitch: -16, headTurn: -20 }],
    [0.5, { headTurn: 25, torsoTurn: 6 }],
  ), { waves: [wv('hipsY', 0.01, 2)] });

c('idle-groove', 'Grooving idle', 'Sways the hips and nods along to music only it can hear.', ['music', 'chill', 'sway'],
  2, true, cycle([
    { ...relax, hipsX: 0.03, hipsRoll: 3, kneeR: 14, torsoRoll: -3 },
    { ...relax, hipsX: -0.03, hipsRoll: -3, kneeL: 14, torsoRoll: 3 },
  ]), { waves: [wv('headPitch', 6, 2, 0, true), wv('armOutL', 4, 2), wv('armOutR', 4, 2)] });

c('idle-look-at-hand', 'Look at hand', 'Raises the right hand to study the fingernails, turns it over, then drops it.', ['bored', 'cool', 'fidget'],
  3, false, seq(
    [0, 'rest'],
    [0.25, { armR: -38, elbowR: 125, armOutR: 8, armTwistR: -35, headPitch: 28, headTurn: -12 }],
    [0.55, { armTwistR: 35, headRoll: -6 }],
    [0.8, { armTwistR: 20 }],
    [1, 'rest'],
  ));

c('idle-scratch-head', 'Scratch head', 'Scratches the top of the head, puzzled.', ['confused', 'puzzled', 'fidget'],
  2.2, false, seq(
    [0, 'rest'],
    [0.25, { armR: -155, armOutR: 60, armTwistR: -64, elbowR: 132, headRoll: -10, headPitch: 8 }],
    [0.35, { elbowR: 124 }], [0.45, { elbowR: 140 }], [0.55, { elbowR: 124 }], [0.65, { elbowR: 140 }],
    [0.78, { elbowR: 132, headRoll: -6 }],
    [1, 'rest'],
  ));

c('idle-crack-knuckles', 'Crack knuckles', 'Laces the fingers, pushes the palms out, then cracks the neck: ready to work.', ['ready', 'tough', 'fidget'],
  2.2, false, seq(
    [0, 'rest'],
    [0.2, { armL: -55, armR: -55, armOutL: -16, armOutR: -16, elbowL: 95, elbowR: 95 }],
    [0.4, { armL: -85, armR: -85, elbowL: 12, elbowR: 12, torsoPitch: 4 }, 'back'],
    [0.55, { armL: -10, armR: -10, armOutL: 8, armOutR: 8, elbowL: 20, elbowR: 20, torsoPitch: 0 }],
    [0.68, { headRoll: 22 }, 'back'], [0.82, { headRoll: -22 }, 'back'],
    [1, 'rest'],
  ));

c('idle-neck-roll', 'Neck roll', 'Rolls the head in a slow circle to loosen the neck.', ['stretch', 'relax', 'fidget'],
  3, false, seq(
    [0, 'rest'],
    [0.2, { headRoll: 24, headPitch: 10 }], [0.4, { headRoll: 0, headPitch: 30 }],
    [0.6, { headRoll: -24, headPitch: 10 }], [0.8, { headRoll: 0, headPitch: -22 }],
    [1, 'rest'],
  ));

c('idle-lean-wall', 'Lean on wall', 'Leans back against a wall with arms folded and one foot crossed over.', ['cool', 'casual', 'waiting'],
  5, true, K([0, { ...armsCrossed, hipsPitch: -6, hipsY: -0.01, legL: -8, legOutL: -9, kneeL: 16, footL: -22, headRoll: -5, headPitch: 3 }]),
  { waves: [...breath(1), wv('headTurn', 5, 1, 0.4)] });

c('idle-rub-hands', 'Rub hands for warmth', 'Hunched, rubs its hands together quickly to keep warm.', ['cold', 'winter', 'rub'],
  1.6, true, K([0, { armL: -20, armR: -20, armOutL: -17, armOutR: -17, elbowL: 115, elbowR: 115, armTwistL: -31, armTwistR: -31, headPitch: 12, torsoPitch: 10, legOutL: -3, legOutR: -3, kneeL: 6, kneeR: 6 }]),
  { waves: [wv('armL', 7, 4), wv('armR', 7, 4, 0.5), wv('hipsY', 0.008, 4, 0, true), wv('torsoTurn', 2, 4)] });

c('idle-fan-face', 'Fan face', 'Too hot: fans its face with the right hand, the other on the hip.', ['hot', 'summer', 'tired'],
  1.2, true, K([0, { armR: -62, armOutR: 32, elbowR: 118, armTwistR: -10, armOutL: 36, armL: 15, elbowL: 81, armTwistL: -70, headPitch: -12, torsoPitch: -3, headRoll: 5 }]),
  { waves: [wv('elbowR', 14, 3), wv('armOutR', 8, 3, 0.25), wv('torsoPitch', -2, 1)] });

c('idle-sad', 'Sad idle', 'Slumped, head hanging, with a slow sigh now and then.', ['sad', 'down', 'lonely'],
  5, true, seq(
    [0, { torsoPitch: 12, headPitch: 28, armL: -4, armR: -4, armOutL: 0, armOutR: 0, elbowL: 5, elbowR: 5, kneeL: 5, kneeR: 5 }],
    [0.35, { torsoPitch: 7, headPitch: 20 }],
    [0.6, { torsoPitch: 16, headPitch: 34 }, 'out'],
  ), { waves: [wv('headTurn', 3, 1)] });

c('idle-angry', 'Angry idle', 'Fists clenched, leaning in and breathing hard.', ['angry', 'mad', 'tense'],
  2, true, K([0, { armL: 5, armR: 5, armOutL: 22, armOutR: 22, elbowL: 35, elbowR: 35, torsoPitch: 9, headPitch: 10, hipsY: -0.03, kneeL: 9, kneeR: 9, legOutL: 9, legOutR: 9 }]),
  { waves: [wv('torsoPitch', -3, 2), wv('armOutL', 3, 2), wv('armOutR', 3, 2), wv('armOutL', 0.8, 14), wv('armOutR', 0.8, 14, 0.5)] });

c('idle-warm-up', 'Warm-up bounce', 'Bounces on the toes and shakes out the hands before a race or match.', ['sport', 'ready', 'athlete'],
  1, true, K([0, { ...ready(14), armOutL: 14, armOutR: 14, elbowL: 20, elbowR: 20 }]),
  { waves: [wv('hipsY', 0.03, 1, 0, true), wv('footL', -10, 1, 0, true), wv('footR', -10, 1, 0, true), wv('armOutL', 7, 4), wv('armOutR', 7, 4, 0.5), wv('elbowL', 12, 4), wv('elbowR', 12, 4, 0.5), wv('headRoll', 4, 1)] });

c('idle-robot', 'Robot idle', 'Stiff arms bent at right angles; the head clicks from side to side.', ['robot', 'mechanical', 'stiff'],
  4, true, seq(
    [0, { armL: -5, armR: -5, elbowL: 90, elbowR: 90, armOutL: 4, armOutR: 4, headTurn: 0, hipsY: 0 }],
    [0.2, { headTurn: 35 }, 'step'], [0.4, { headTurn: 0, hipsY: -0.015 }, 'step'],
    [0.6, { headTurn: -35, hipsY: 0 }, 'step'], [0.8, { headTurn: 0 }, 'step'],
    [0.9, { elbowL: 70 }, 'step'], [0.95, { elbowL: 90 }, 'step'],
  ));

c('idle-zombie', 'Zombie idle', 'Arms stretched forward, head lolling, swaying on the spot.', ['zombie', 'undead', 'spooky'],
  3.5, true, K([0, { armL: -85, armR: -78, armOutL: 6, armOutR: 2, elbowL: 10, elbowR: 18, headRoll: 18, headPitch: 14, torsoPitch: 10, kneeL: 10, kneeR: 20, hipsY: -0.03 }]),
  { waves: [wv('hipsRoll', 4, 1), wv('headRoll', 7, 1, 0.2), wv('torsoTurn', 5, 1, 0.1), wv('armL', 5, 2), wv('armR', 5, 2, 0.4)] });

c('idle-elder', 'Old-timer idle', 'Hunched over with one hand behind the back, a little shaky.', ['old', 'elderly', 'grandpa'],
  3, true, K([0, { torsoPitch: 26, headPitch: -16, kneeL: 14, kneeR: 14, hipsY: -0.03, armL: 25, armOutL: 8, elbowL: 65, armTwistL: -40, armR: -22, armOutR: 10, elbowR: 40 }]),
  { waves: [wv('headTurn', 1.5, 9), wv('elbowR', 1.5, 11), ...breath(1)] });

c('idle-kid-fidget', 'Fidgety kid', 'Swings both arms and twists back and forth, unable to stand still.', ['kid', 'restless', 'playful'],
  2, true, K([0, { ...relax, elbowL: 15, elbowR: 15 }]),
  { waves: [wv('torsoTurn', 22, 1), wv('hipsTurn', 8, 1), wv('armOutL', 18, 1, 0.25), wv('armOutR', 18, 1, 0.75), wv('headTurn', -8, 1), wv('footL', -8, 2, 0, true), wv('footR', -8, 2, 0, true)] });

c('idle-attention', 'Stand at attention', 'Straight back, arms tight at the sides, chin up and perfectly still.', ['military', 'formal', 'still'],
  4, true, K([0, { armOutL: 1, armOutR: 1, legOutL: -2, legOutR: -2, headPitch: -4, torsoPitch: -2 }]), { waves: breath(1, 0.5) });

c('idle-at-ease', 'At ease', 'Feet apart and hands behind the back, calm and steady.', ['military', 'guard', 'calm'],
  4, true, K([0, { ...handsBehind, legOutL: 14, legOutR: 14, hipsY: -0.02, headPitch: -2 }]), { waves: breath(1) });

c('idle-catch-breath', 'Catching breath', 'Bent over with hands on the knees, panting after a run.', ['tired', 'panting', 'after run'],
  1.5, true, K([0, { ...squat(40), torsoPitch: 52, headPitch: -28, armL: -45, armR: -45, armOutL: -4, armOutR: -4, elbowL: 4, elbowR: 4 }]),
  { waves: [wv('torsoPitch', -4, 3), wv('headPitch', -3, 3, 0.1), wv('hipsY', 0.006, 3)] });

c('idle-shade-eyes', 'Look into the distance', 'Shades the eyes with a hand and slowly scans the horizon.', ['search', 'explore', 'lookout'],
  4, true, seq(
    [0, { armR: -124, armOutR: 20, elbowR: 113, armTwistR: -74, headPitch: -6, headTurn: -30, torsoTurn: -8, footL: -6, footR: -6, hipsY: 0.01 }],
    [0.45, { headTurn: 30, torsoTurn: 8 }],
    [0.55, { headTurn: 28 }],
  ));

c('idle-balance', 'Balance on one leg', 'Stands on the left leg with the right knee up and arms out, wobbling.', ['balance', 'playful', 'flamingo'],
  3, true, K([0, { ...armsT, legR: -55, kneeR: 85, footR: -10, hipsX: 0.05, kneeL: 6 }]),
  { waves: [wv('hipsRoll', 4, 1), wv('torsoRoll', -6, 1), wv('armOutL', 10, 1), wv('armOutR', -10, 1), wv('headRoll', -3, 1)] });

c('idle-sleepy', 'Dozing off', 'Head slowly droops while standing, then jerks awake.', ['sleepy', 'tired', 'funny'],
  4, true, seq(
    [0, { ...relax, headPitch: 0, torsoPitch: 2, kneeL: 4, kneeR: 4 }],
    [0.72, { headPitch: 38, torsoPitch: 10, kneeL: 9, kneeR: 9, armOutL: 3, armOutR: 3 }, 'in'],
    [0.8, { headPitch: -12, torsoPitch: -4, kneeL: 2, kneeR: 2, armOutL: 14, armOutR: 14 }, 'back'],
    [0.92, { headPitch: 0, torsoPitch: 2, armOutL: 6, armOutR: 6 }],
  ));

c('idle-pockets', 'Hands in pockets', 'Casual stance with hands tucked into the pockets, nodding to itself.', ['casual', 'cool', 'chill'],
  3, true, K([0, { ...handsPockets, hipsX: 0.02, kneeR: 8, legOutR: 5 }]),
  { waves: [wv('headPitch', 4, 2, 0, true), wv('torsoTurn', 3, 1)] });
