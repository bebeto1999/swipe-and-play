/** Moves: crouching, crawling, climbing, pushing, dodging, turning and other ways of getting around. */
import type { AnimClip, Pose } from './clip';
import { armsT, breath, cycle, gait, K, lieFront, maker, mirror, mirrorClip, seq, spinEnd, squat, wv } from './library-kit';

export const MOVE_CLIPS: AnimClip[] = [];
const c = maker('Moves', MOVE_CLIPS);

const crouchPose: Pose = { ...squat(105), torsoPitch: 30, armL: -30, armR: -30, armOutL: 12, armOutR: 12, elbowL: 50, elbowR: 50, headPitch: -18 };

c('crouch', 'Crouch down', 'Drops quickly from standing into a low crouch and stays there.', ['crouch', 'duck', 'stealth'],
  0.4, false, seq([0, 'rest'], [1, crouchPose, 'out']));
c('crouch-idle', 'Crouch idle', 'Holds a low crouch, breathing and glancing around.', ['crouch', 'stealth', 'hide', 'loop'],
  3, true, K([0, crouchPose]), { waves: [...breath(1), wv('headTurn', 20, 1), wv('hipsY', 0.008, 2)] });
c('crouch-stand', 'Stand up from crouch', 'Rises from a crouch back to standing.', ['crouch', 'stand up'],
  0.5, false, seq([0, crouchPose], [1, 'rest']));
{
  // Knee keys add to the crouch's base bend: 95 at contact up to 135 while the leg swings through.
  const g = gait({ dur: 1.1, stride: 18, knee: 40, kneeContact: 0, kneeSupport: 10, kneePush: 15, arm: 10, bob: 0.02, foot: 4, twist: 4,
    base: { ...crouchPose, kneeL: 95, kneeR: 95, footL: 35, footR: 35 } });
  c('crouch-walk', 'Crouch walk', 'Moves forward while staying low in a crouch.', ['crouch', 'stealth', 'sneak', 'locomotion'],
    1.1, true, g.keys, { waves: g.waves, speed: 0.9 });
}

const crawlBase: Pose = { hipsY: -0.47, legL: 0, legR: 0, kneeL: 90, kneeR: 90, footL: -50, footR: -50, torsoPitch: 85, armL: -88, armR: -88, armOutL: 4, armOutR: 4, elbowL: 5, elbowR: 5, headPitch: -55 };
c('crawl', 'Crawl', 'On hands and knees, moving opposite hand and knee together.', ['crawl', 'baby', 'tunnel', 'locomotion'],
  1.2, true, K([0, crawlBase]), {
    waves: [wv('legL', 16, 1, 0.75), wv('legR', 16, 1, 0.25), wv('armL', 16, 1, 0.25), wv('armR', 16, 1, 0.75), wv('hipsRoll', 3, 1), wv('torsoTurn', 4, 1, 0.25), wv('hipsY', 0.012, 2)],
    speed: 0.5,
  });

c('crawl-army', 'Army crawl', 'Flat on the belly, pulling forward with alternate elbows and knees.', ['crawl', 'belly', 'military', 'stealth', 'locomotion'],
  1.6, true, K([0, { ...lieFront, hipsY: -0.82, armL: -150, armR: -150, armOutL: 40, armOutR: 40, elbowL: 90, elbowR: 90, legOutL: 25, legOutR: 25, kneeL: 50, kneeR: 50, headPitch: -35 }]), {
    waves: [wv('armL', 25, 1, 0.25), wv('armR', 25, 1, 0.75), wv('legOutL', 15, 1, 0.75), wv('legOutR', 15, 1, 0.25), wv('kneeL', 35, 1, 0.75), wv('kneeR', 35, 1, 0.25), wv('hipsRoll', 5, 1), wv('headTurn', 6, 1)],
    speed: 0.3,
  });

const climbA: Pose = { armL: -172, armR: -120, armOutL: 12, armOutR: 15, elbowL: 25, elbowR: 95, legL: -62, kneeL: 95, legR: -8, kneeR: 15, footL: 15, footR: -10, torsoPitch: 8, headPitch: -25 };
c('climb', 'Climb wall', 'Climbs up a wall or rope, reaching high with one hand while the opposite foot pushes.', ['climb', 'wall', 'rope', 'vertical'],
  1.2, true, cycle([climbA, mirror(climbA)]), { waves: [wv('hipsY', 0.03, 2, 0.1)], speed: 0.6 });
const ladderA: Pose = { armL: -150, armR: -105, armOutL: 10, armOutR: 10, elbowL: 60, elbowR: 110, legL: -55, kneeL: 85, legR: -5, kneeR: 10, footL: 10, torsoPitch: 4, headPitch: -15 };
c('climb-ladder', 'Climb ladder', 'Goes up a ladder rung by rung, hands and feet alternating.', ['climb', 'ladder', 'vertical'],
  0.9, true, cycle([ladderA, mirror(ladderA)]), { waves: [wv('hipsY', 0.02, 2, 0.1)], speed: 0.7 });
{
  const g = gait({ dur: 1.2, stride: 15, legBias: -28, knee: 88, kneeContact: 55, kneeSupport: 30, kneePush: 12, arm: 12, bob: 0.06, foot: 8, twist: 4,
    base: { torsoPitch: 12, headPitch: 8, elbowL: 20, elbowR: 20 } });
  c('climb-stairs', 'Walk upstairs', 'Climbs steps: lifts the thigh high, plants the foot and pushes up, leaning a little in.', ['stairs', 'climb', 'steps', 'locomotion'],
    1.2, true, g.keys, { waves: g.waves, speed: 0.6 });
}
c('mantle', 'Climb up ledge', 'From hanging below a ledge (root at the ledge top), pulls up, gets a knee over and stands.', ['climb', 'ledge', 'parkour', 'mantle'],
  1.4, false, seq(
    [0, { hipsY: -1.0, armL: -175, armR: -175, armOutL: 12, armOutR: 12, elbowL: 15, elbowR: 15, legL: -5, legR: 5, kneeL: 10, kneeR: 15, headPitch: -20 }],
    [0.3, { hipsY: -0.55, armL: -60, armR: -60, elbowL: 140, elbowR: 140, legL: -30, kneeL: 50, legR: -10, kneeR: 40, torsoPitch: 15 }],
    [0.5, { hipsY: -0.25, armL: -10, armR: -10, armOutL: 25, armOutR: 25, elbowL: 25, elbowR: 25, torsoPitch: 45, legR: -100, kneeR: 120, legL: 10, kneeL: 20, headPitch: -10 }],
    [0.75, { ...squat(100), torsoPitch: 35, armL: -40, armR: -40, armOutL: 15, armOutR: 15, elbowL: 30, elbowR: 30, headPitch: -15 }],
    [1, 'rest'],
  ));
c('hang', 'Hang', 'Hangs from a ledge or bar by both hands, legs dangling.', ['hang', 'ledge', 'bar', 'loop'],
  2.5, true, K([0, { armL: -175, armR: -175, armOutL: 14, armOutR: 14, elbowL: 12, elbowR: 12, legL: -5, legR: 3, kneeL: 12, kneeR: 18, footL: -20, footR: -20, headPitch: -15 }]),
  { waves: [wv('legL', 5, 1), wv('legR', 5, 1, 0.1), wv('hipsPitch', 2, 1, 0.2)] });
c('shimmy', 'Ledge shimmy', 'Hanging from a ledge, moves sideways to its left hand over hand.', ['hang', 'ledge', 'sideways', 'climb'],
  1.2, true, cycle([
    { armL: -175, armR: -175, armOutL: 30, armOutR: 5, elbowL: 15, elbowR: 25, legL: -5, legR: 3, kneeL: 12, kneeR: 18, footL: -20, footR: -20, hipsX: 0.04, headTurn: 25, headPitch: -15 },
    { armL: -175, armR: -175, armOutL: 8, armOutR: 25, elbowL: 25, elbowR: 15, legL: -5, legR: 3, kneeL: 12, kneeR: 18, footL: -20, footR: -20, hipsX: -0.04, headTurn: 25, headPitch: -15 },
  ]), { speed: 0.4 });

{
  const g = gait({ dur: 1.1, stride: 20, legBias: 12, knee: 60, kneeContact: 30, kneeSupport: 35, kneePush: 15, arm: 0, bob: 0.02, foot: 10,
    base: { torsoPitch: 38, armL: -125, armR: -125, armOutL: 12, armOutR: 12, elbowL: 55, elbowR: 55, headPitch: -30, hipsY: -0.08 } });
  c('push', 'Push heavy', 'Leans into something heavy with both hands, legs driving step by step.', ['push', 'heavy', 'box', 'strength', 'locomotion'],
    1.1, true, g.keys, { waves: [...g.waves, wv('elbowL', 6, 2), wv('elbowR', 6, 2)], speed: 0.6 });
}
{
  const g = gait({ dur: 1.3, stride: 14, knee: 45, kneeContact: 25, kneeSupport: 35, kneePush: 25, arm: 0, bob: 0.02, backward: true, foot: 8,
    base: { ...squat(40), torsoPitch: -18, armL: -80, armR: -75, armOutL: -6, armOutR: -2, elbowL: 30, elbowR: 30, headPitch: 5 } });
  c('pull', 'Pull rope', 'Leans back and walks backwards, hauling a rope or heavy load hand over hand.', ['pull', 'rope', 'tug', 'strength', 'locomotion'],
    1.3, true, g.keys, { waves: [...g.waves, wv('elbowL', 25, 1), wv('elbowR', 25, 1, 0.5), wv('armL', 10, 1, 0.5), wv('armR', 10, 1)], speed: 0.5 });
}

c('slide', 'Feet-first slide', 'Drops into a baseball-style slide with the lead leg out, then gets back up.', ['slide', 'baseball', 'parkour'],
  1.3, false, seq(
    [0, { legL: -30, kneeL: 12, legR: 22, kneeR: 30, armL: 30, armR: -40, elbowL: 85, elbowR: 85, torsoPitch: 10 }],
    [0.15, { hipsY: -0.64, legL: -82, kneeL: 8, footL: 15, legR: -80, legOutR: 35, kneeR: 115, footR: 0, torsoPitch: -30, armL: -110, armR: 20, armOutL: 40, armOutR: 40, elbowL: 10, elbowR: 10, headPitch: 10 }, 'out'],
    [0.6, { torsoPitch: -25 }],
    [0.8, { ...squat(70), legOutR: 0, torsoPitch: 25, armL: -30, armR: -30, armOutL: 15, armOutR: 15, elbowL: 30, elbowR: 30, headPitch: 0, footL: 30, footR: 30 }],
    [1, 'rest'],
  ));
c('dodge-roll', 'Dodge roll', 'Dives forward into a tucked roll and comes up in a crouch, ready.', ['dodge', 'roll', 'evade', 'combat'],
  1.0, false, seq(
    [0, 'rest'],
    [0.15, { ...squat(100), torsoPitch: 55, headPitch: 35, armL: -70, armR: -70, elbowL: 40, elbowR: 40 }],
    [0.35, { hipsPitch: 75, hipsY: -0.6, legL: -110, legR: -110, kneeL: 140, kneeR: 140, footL: 0, footR: 0, torsoPitch: 35, headPitch: 50, armL: -50, armR: -50, elbowL: 100, elbowR: 100 }, 'linear'],
    [0.55, { hipsPitch: 40, hipsY: -0.55 }],
    [0.75, { ...squat(95), hipsPitch: 0, torsoPitch: 30, headPitch: -10, armL: -40, armR: -40, elbowL: 50, elbowR: 50 }, 'out'],
    [1, 'rest'],
  ));
const dodgeL = c('dodge-left', 'Sidestep dodge left', 'Hops quickly to its left, leaning away from a hit, then recovers.', ['dodge', 'evade', 'sidestep', 'combat'],
  0.7, false, seq(
    [0, 'rest'],
    [0.3, { hipsX: 0.32, hipsRoll: 18, hipsY: -0.12, legOutR: 28, kneeL: 55, legL: -20, footL: 15, torsoRoll: 10, armOutL: 50, armOutR: 35, elbowL: 40, elbowR: 40, headRoll: 5 }, 'out'],
    [0.6, { hipsX: 0.28 }],
    [1, 'rest'],
  ));
MOVE_CLIPS.push(mirrorClip(dodgeL, 'dodge-right', 'Sidestep dodge right', 'Hops quickly to its right, leaning away from a hit, then recovers.'));
c('dodge-lean-back', 'Lean-back dodge', 'Bends far backwards to let something fly overhead, arms flailing, then snaps up.', ['dodge', 'matrix', 'evade', 'slow motion'],
  1.4, false, seq(
    [0, 'rest'],
    [0.3, { torsoPitch: -55, hipsPitch: -18, hipsY: -0.25, kneeL: 70, kneeR: 70, legL: -10, legR: -10, footL: 20, footR: 20, armOutL: 100, armOutR: 100, armL: 20, armR: 20, elbowL: 30, elbowR: 30, headPitch: -20 }, 'out'],
    [0.6, { armOutL: 110, armOutR: 90 }],
    [0.8, { torsoPitch: 10, hipsPitch: 0, hipsY: -0.06, kneeL: 15, kneeR: 15, armOutL: 20, armOutR: 20, headPitch: 0 }, 'back'],
    [1, 'rest'],
  ));
c('duck', 'Duck', 'Ducks down fast with the arms over the head, then pops back up.', ['duck', 'dodge', 'cover', 'scared'],
  0.8, false, seq(
    [0, 'rest'],
    [0.25, { ...squat(110), torsoPitch: 40, armOutL: 110, armOutR: 110, armL: -50, armR: -50, elbowL: 120, elbowR: 120, headPitch: 40 }, 'out'],
    [0.6, { headPitch: 35 }],
    [1, 'rest'],
  ));
c('cartwheel', 'Cartwheel', 'Arms up, tips sideways onto the hands with legs spread wide like a wheel, and comes up again.', ['cartwheel', 'gymnastics', 'acrobat', 'playful'],
  1.4, false, seq(
    [0, 'rest'],
    [0.15, { armOutL: 165, armOutR: 165, legOutL: 22, hipsY: -0.04, kneeL: 15 }],
    [0.35, { hipsRoll: 55, hipsX: 0.15, hipsY: -0.05, legOutL: 30, legOutR: 45, kneeL: 20, armOutL: 175, armOutR: 165 }],
    [0.5, { hipsRoll: 90, hipsX: 0.2, hipsY: 0.05, legOutL: 60, legOutR: 60, kneeL: 0, armOutL: 178, armOutR: 178, headRoll: 10 }],
    [0.7, { hipsRoll: 45, hipsX: 0.25, hipsY: -0.05, legOutL: 50, legOutR: 20, kneeR: 15 }],
    [0.85, { hipsRoll: 0, hipsX: 0.2, legOutL: 15, legOutR: 10, kneeR: 0, armOutL: 150, armOutR: 150, headRoll: 0 }],
    [1, 'rest'],
  ));

const turnL = c('turn-left', 'Turn left', 'Steps around on the spot to face 90 degrees to its left (the engine turns the character).', ['turn', 'rotate', 'in place'],
  0.8, false, seq(
    [0, 'rest'],
    [0.3, { hipsTurn: 25, legL: -12, legOutL: 10, kneeL: 30, footL: 5, headTurn: 25, armOutL: 8, armOutR: 8 }],
    [0.6, { hipsTurn: 65, legL: 0, legOutL: 3, kneeL: 5, kneeR: 30, legR: -10, headTurn: 15 }],
    [0.9, { hipsTurn: 90, kneeR: 0, legR: 0, legOutL: 0, headTurn: 0, armOutL: 0, armOutR: 0, footL: 0 }],
    [1, { hipsTurn: 90 }],
  ));
MOVE_CLIPS.push(mirrorClip(turnL, 'turn-right', 'Turn right', 'Steps around on the spot to face 90 degrees to its right (the engine turns the character).'));
c('turn-around', 'Turn around', 'Steps around on the spot to face the other way (180 degrees).', ['turn', 'rotate', 'about face'],
  1.1, false, seq(
    [0, 'rest'],
    [0.2, { hipsTurn: 20, headTurn: 40, legL: -10, kneeL: 30, legOutL: 8 }],
    [0.45, { hipsTurn: 80, headTurn: 30, legL: 0, kneeL: 5, kneeR: 35, legR: -10, legOutL: 0 }],
    [0.7, { hipsTurn: 140, headTurn: 15, kneeR: 5, legR: 0, kneeL: 30, legL: -8 }],
    [0.92, { hipsTurn: 180, headTurn: 0, kneeL: 0, legL: 0 }],
    [1, { hipsTurn: 180 }],
  ));
{
  const g = gait({ dur: 1.5, stride: 12, knee: 40, arm: 0, bob: 0.01, foot: 8, twist: 0, hipTwist: 0,
    extraWaves: [wv('torsoRoll', 6, 1, 0.1), wv('armOutL', 10, 1, 0.6), wv('armOutR', -10, 1, 0.6), wv('hipsX', 0.02, 1)],
    base: { ...armsT, legOutL: -5, legOutR: -5, elbowL: 10, elbowR: 10, headPitch: 20 } });
  c('beam-walk', 'Balance beam walk', 'Arms out wide, places one foot right in front of the other along a narrow beam.', ['balance', 'beam', 'tightrope', 'careful', 'locomotion'],
    1.5, true, g.keys, { waves: g.waves, speed: 0.45 });
}
c('vault', 'Vault over', 'Plants both hands on an obstacle and swings the legs over to the side, landing on the far side.', ['vault', 'parkour', 'obstacle', 'hurdle'],
  1.0, false, seq(
    [0, { legL: -25, kneeL: 15, legR: 20, kneeR: 30, armL: 25, armR: -35, elbowL: 80, elbowR: 80, torsoPitch: 10 }],
    [0.2, { hipsY: 0.1, legL: 10, kneeL: 30, legR: -20, kneeR: 50, torsoPitch: 50, armL: -60, armR: -60, elbowL: 10, elbowR: 10, armOutL: 10, armOutR: 10, headPitch: -20 }],
    [0.45, { hipsY: 0.5, legL: -80, legR: -80, kneeL: 30, kneeR: 30, legOutL: 20, hipsRoll: 25, torsoPitch: 20, armL: -30, armR: -30, headPitch: -5 }, 'out'],
    [0.7, { hipsY: 0.1, hipsRoll: 0, legL: -20, legR: -15, kneeL: 25, kneeR: 20, legOutL: 0, armL: -60, armR: -60, armOutL: 40, armOutR: 40, torsoPitch: 8 }, 'in'],
    [0.85, { ...squat(55), armL: -50, armR: -50 }, 'out'],
    [1, 'rest'],
  ));
c('rope-swing', 'Rope swing', 'Hangs from a rope or vine with both hands and swings back and forth.', ['swing', 'rope', 'vine', 'jungle'],
  2.0, true, K([0, { armL: -172, armR: -172, armOutL: 4, armOutR: 4, elbowL: 25, elbowR: 25, legL: -25, legR: -25, kneeL: 30, kneeR: 30, legOutL: -3, legOutR: -3, footL: -15, footR: -15, headPitch: -10 }]),
  { waves: [wv('hipsPitch', 28, 1), wv('legL', 18, 1, 0.12), wv('legR', 18, 1, 0.12), wv('kneeL', 12, 1, 0.2), wv('kneeR', 12, 1, 0.2), wv('armL', -10, 1, 0.05), wv('armR', -10, 1, 0.05)] });
c('squeeze', 'Squeeze through gap', 'Body turned sideways and flattened, shuffles through a narrow gap to its left.', ['squeeze', 'narrow', 'sideways', 'sneak', 'locomotion'],
  1.2, true, cycle([
    { hipsTurn: -85, headTurn: 70, torsoPitch: -4, armOutL: -4, armOutR: -4, legOutL: 0, legOutR: 0, hipsY: -0.02 },
    { hipsTurn: -85, headTurn: 70, torsoPitch: -4, armOutL: -4, armOutR: -4, legOutL: 16, kneeL: 20, legOutR: 0, hipsY: -0.02 },
    { hipsTurn: -85, headTurn: 70, torsoPitch: -4, armOutL: -4, armOutR: -4, legOutL: 12, legOutR: 10, hipsY: -0.05 },
    { hipsTurn: -85, headTurn: 70, torsoPitch: -4, armOutL: -4, armOutR: -4, legOutL: 0, legOutR: 2, kneeR: 20, hipsY: -0.02 },
  ]), { speed: 0.35 });
c('peek', 'Peek around corner', 'Leans sideways to peek around a corner on its right, then snaps back to hide.', ['peek', 'stealth', 'corner', 'spy'],
  2.4, false, seq(
    [0, 'rest'],
    [0.25, { torsoRoll: -24, hipsX: -0.06, hipsRoll: -4, headRoll: -12, headTurn: -15, armL: -60, armOutL: 30, elbowL: 70, kneeR: 15, legOutR: 8 }],
    [0.45, { headTurn: -25 }], [0.6, { headTurn: -8 }],
    [0.72, { torsoRoll: 0, hipsX: 0, hipsRoll: 0, headRoll: 0, headTurn: 0 }, 'back'],
    [1, 'rest'],
  ));
c('take-cover', 'Take cover', 'Crouches low with its back pressed to a wall, glancing left and right.', ['cover', 'hide', 'stealth', 'shooter', 'loop'],
  3, true, seq(
    [0, { ...squat(110), torsoPitch: 12, hipsPitch: -5, armL: -50, armR: -50, armOutL: 10, armOutR: 10, elbowL: 80, elbowR: 80, headTurn: 0 }],
    [0.2, { headTurn: 55 }, 'out'], [0.45, { headTurn: 50 }],
    [0.6, { headTurn: -55 }, 'out'], [0.85, { headTurn: -50 }],
  ), { waves: breath(2) });
const barsA: Pose = { armL: -178, armR: -150, armOutL: 8, armOutR: 18, elbowL: 10, elbowR: 30, hipsTurn: 12, legL: -20, legR: -10, kneeL: 30, kneeR: 25, headPitch: -15 };
c('monkey-bars', 'Monkey bars', 'Swings along overhead bars, one hand reaching ahead of the other.', ['hang', 'bars', 'playground', 'climb', 'locomotion'],
  1.4, true, cycle([barsA, mirror(barsA)]), { waves: [wv('hipsPitch', 10, 2), wv('legL', 8, 2, 0.1), wv('legR', 8, 2, 0.1)], speed: 0.8 });
c('pole-slide', 'Slide down pole', 'Hugs a pole with arms and legs wrapped and slides down like a firefighter.', ['pole', 'slide', 'firefighter', 'vertical'],
  1, true, K([0, { armL: -75, armR: -65, armOutL: -10, armOutR: -10, elbowL: 70, elbowR: 60, legL: -40, kneeL: 60, legOutL: -8, legR: -20, kneeR: 80, headPitch: 20, headTurn: 15 }]),
  { waves: [wv('hipsY', 0.01, 4), wv('elbowL', 3, 2)] });
c('teeter-edge', 'Teeter on edge', 'On the toes at a cliff edge, leaning out and windmilling both arms.', ['balance', 'edge', 'cliff', 'funny', 'loop'],
  1.6, true, K([0, { footL: -20, footR: -20, hipsY: 0.02, torsoPitch: 25, armL: -90, armR: -90, armOutL: 30, armOutR: 30, elbowL: 10, elbowR: 10, headPitch: 20 }]),
  { waves: [wv('armL', 80, 2), wv('armR', 80, 2, 0.5), wv('torsoPitch', 6, 1), wv('hipsPitch', 3, 1)] });
