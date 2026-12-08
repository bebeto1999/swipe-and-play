/**
 * Fighting: punches, kicks, sword and shield, hit reactions, knockdowns and taunts. Strikes start
 * from and return to the boxing guard (or sword stance); the guard and straight punches follow the
 * long stance and extended lead arm of Muybridge's boxing plates.
 */
import type { AnimClip, Pose } from './clip';
import { guard, K, floorRise, kneelBoth, kneelR, lieBack, lieFront, maker, mirrorClip, seq, sitKneesUp, squat, swordReady, wv } from './library-kit';

export const FIGHT_CLIPS: AnimClip[] = [];
const c = maker('Fight', FIGHT_CLIPS);

// --------------------------------------------------------------------------------- Strikes
c('punch-cross', 'Right cross', 'From the guard, turns the hips and drives a straight right punch, heel lifting, then returns.', ['punch', 'boxing', 'cross', 'attack'],
  0.6, false, seq(
    [0, guard],
    [0.35, { hipsTurn: 8, torsoTurn: 28, armR: -90, elbowR: 4, armOutR: 4, footR: -25, kneeR: 28, armL: -50, elbowL: 135, headPitch: 6 }, 'out'],
    [0.7, guard],
    [1, guard],
  ));
const hookL = c('punch-hook-left', 'Left hook', 'Swings the left fist round in a flat arc with the elbow up, pivoting on the lead foot.', ['punch', 'boxing', 'hook', 'attack'],
  0.7, false, seq(
    [0, guard],
    [0.2, { torsoTurn: 25, armL: -40, armOutL: 40 }],
    [0.45, { torsoTurn: -30, hipsTurn: -35, armL: -50, armOutL: 85, elbowL: 95, armTwistL: -10, footL: -15, headPitch: 10 }, 'in'],
    [0.75, guard],
    [1, guard],
  ));
FIGHT_CLIPS.push(mirrorClip(hookL, 'punch-hook-right', 'Right hook', 'Swings the right fist round in a flat arc from a southpaw guard.'));
c('uppercut', 'Uppercut', 'Dips low, then drives the right fist straight up under the chin, rising onto the toes.', ['punch', 'uppercut', 'boxing', 'attack'],
  0.8, false, seq(
    [0, guard],
    [0.3, { ...guard, ...squat(45), hipsTurn: -20, torsoTurn: -15, armR: 15, elbowR: 95, armOutR: 15, torsoPitch: 18 }],
    [0.5, { hipsY: 0.02, legL: -14, legR: 12, kneeL: 15, kneeR: 10, footL: 0, footR: -20, torsoTurn: 30, torsoPitch: -8, armR: -115, elbowR: 100, armOutR: 5, headPitch: -6 }, 'out'],
    [0.8, guard],
    [1, guard],
  ));
c('punch-combo', 'Jab-cross-hook', 'A fast three-punch combination: left jab, right cross, left hook.', ['punch', 'combo', 'boxing', 'attack'],
  1.2, false, seq(
    [0, guard],
    [0.15, { armL: -88, elbowL: 5, armOutL: 5, torsoTurn: -10 }, 'out'],
    [0.28, { armL: -60, elbowL: 112, armOutL: -10, torsoTurn: 10 }],
    [0.42, { torsoTurn: 30, hipsTurn: 5, armR: -90, elbowR: 4, armOutR: 4, footR: -25, kneeR: 28 }, 'out'],
    [0.55, { torsoTurn: 15, armR: -49, elbowR: 123, armOutR: 0, footR: 0, kneeR: 18 }],
    [0.7, { torsoTurn: -30, hipsTurn: -35, armL: -50, armOutL: 85, elbowL: 95, footL: -15 }, 'in'],
    [0.85, guard],
    [1, guard],
  ));
c('haymaker', 'Haymaker', 'A huge cartoon wind-up: the right arm circles way back, then swings round in a wild punch.', ['punch', 'cartoon', 'wild', 'attack'],
  1.2, false, seq(
    [0, 'rest'],
    [0.35, { torsoTurn: -50, hipsTurn: -20, armR: 60, armOutR: 60, elbowR: 40, armL: -60, armOutL: 30, elbowL: 40, legR: 20, kneeR: 25, legL: -15, kneeL: 25, hipsY: -0.06, torsoPitch: -8 }],
    [0.5, { torsoTurn: 45, hipsTurn: 25, armR: -95, armOutR: 50, elbowR: 15, armL: 20, armOutL: 20, torsoPitch: 15, legR: -10 }, 'in'],
    [0.62, { torsoTurn: 60, armR: -70, armOutR: -20 }, 'out'],
    [1, 'rest'],
  ));
c('elbow-strike', 'Elbow strike', 'Steps in and whips the right elbow across at head height.', ['elbow', 'strike', 'muay thai', 'attack'],
  0.7, false, seq(
    [0, guard],
    [0.4, { torsoTurn: 40, hipsTurn: 10, armR: -75, armOutR: 70, elbowR: 150, armTwistR: -20, footR: -20, kneeR: 25 }, 'out'],
    [0.75, guard], [1, guard],
  ));
c('headbutt', 'Headbutt', 'Grabs forward, rears the head back and snaps it forward.', ['headbutt', 'brawl', 'attack'],
  0.8, false, seq(
    [0, 'rest'],
    [0.35, { armL: -85, armR: -85, armOutL: 15, armOutR: 15, elbowL: 60, elbowR: 60, torsoPitch: -15, headPitch: -25 }],
    [0.5, { torsoPitch: 28, headPitch: 30, hipsY: -0.03 }, 'in'],
    [0.7, { torsoPitch: 10, headPitch: 5 }],
    [1, 'rest'],
  ));

// ------------------------------------------------------------------------------------ Kicks
c('kick-front', 'Front kick', 'Chambers the right knee high, then snaps the foot straight out in front.', ['kick', 'karate', 'martial arts', 'attack'],
  0.8, false, seq(
    [0, guard],
    [0.3, { legR: -90, kneeR: 105, footR: 10, kneeL: 15, torsoPitch: -5 }],
    [0.48, { legR: -88, kneeR: 5, footR: 25, torsoPitch: -18, headPitch: 10 }, 'out'],
    [0.65, { legR: -85, kneeR: 100 }],
    [1, guard],
  ));
c('kick-roundhouse', 'Roundhouse kick', 'Pivots on the left foot, lifts the right knee out to the side and whips the shin round.', ['kick', 'roundhouse', 'martial arts', 'attack'],
  0.9, false, seq(
    [0, guard],
    [0.3, { hipsTurn: -60, hipsRoll: 20, legR: -60, legOutR: 55, kneeR: 110, footL: -10, torsoRoll: 12, armR: -20, armOutR: 40, elbowR: 60 }],
    [0.48, { hipsTurn: -85, kneeR: 8, legOutR: 65, legR: -45, footR: -30, torsoRoll: 22, headTurn: 50 }, 'out'],
    [0.65, { kneeR: 100 }],
    [1, guard],
  ));
c('kick-side', 'Side kick', 'Turns side-on and thrusts the right heel straight out sideways, leaning away.', ['kick', 'side kick', 'karate', 'attack'],
  0.9, false, seq(
    [0, guard],
    [0.3, { hipsTurn: -80, legR: -50, kneeR: 110, legOutR: 25, torsoRoll: 15, headTurn: 70 }],
    [0.5, { legOutR: 68, legR: -10, kneeR: 3, footR: 15, torsoRoll: 35, hipsRoll: 15 }, 'out'],
    [0.68, { legOutR: 30, legR: -45, kneeR: 105 }],
    [1, guard],
  ));
c('kick-spin', 'Spinning back kick', 'Spins round on the front foot and drives the right heel straight back at the target.', ['kick', 'spin', 'martial arts', 'attack'],
  1.1, false, seq(
    [0, guard],
    [0.3, { hipsTurn: -180, headTurn: -60, kneeR: 90, legR: -30 }],
    [0.45, { legR: 65, kneeR: 5, footR: -30, torsoPitch: 35, headTurn: -70 }, 'out'],
    [0.6, { legR: 10, kneeR: 60, torsoPitch: 10 }],
    [0.85, { rest: { ...guard, hipsTurn: -340 } }],
    [0.985, { hipsTurn: -360 }],
    [1, { hipsTurn: 0 }, 'step'],
  ));
c('knee-strike', 'Knee strike', 'Grabs forward, pulls down and drives the right knee up hard.', ['knee', 'muay thai', 'clinch', 'attack'],
  0.8, false, seq(
    [0, guard],
    [0.3, { armL: -100, armR: -100, armOutL: 10, armOutR: 10, elbowL: 50, elbowR: 50, torsoPitch: 0 }],
    [0.5, { legR: -100, kneeR: 120, footR: -20, armL: -60, armR: -60, elbowL: 80, elbowR: 80, torsoPitch: 12, footL: -15, hipsY: 0.02 }, 'out'],
    [0.7, { legR: -20, kneeR: 30, footR: 0, footL: 0, hipsY: 0 }],
    [1, guard],
  ));
c('kick-flying', 'Flying kick', 'Leaps forward and shoots the right leg straight out mid-air, the left tucked under.', ['kick', 'jump', 'flying', 'attack'],
  1.0, false, seq(
    [0, 'rest'], [0.2, { ...squat(60), armL: 30, armR: 30, torsoPitch: 25 }],
    [0.42, { hipsY: 0.6, legR: -85, kneeR: 5, footR: 20, legL: -60, kneeL: 130, torsoPitch: -15, armL: -90, armOutL: 40, elbowL: 60, armR: 20, armOutR: 40, headPitch: 10 }, 'out'],
    [0.62, { hipsY: 0.3 }, 'in'],
    [0.78, { ...squat(60), torsoPitch: 20, armL: -50, armR: -50, armOutL: 20, armOutR: 20, headPitch: 0 }, 'in'],
    [1, 'rest'],
  ));
c('ground-pound', 'Ground pound', 'Leaps up and slams both fists into the ground from a deep squat.', ['slam', 'smash', 'hulk', 'attack'],
  1.2, false, seq(
    [0, 'rest'], [0.2, { ...squat(40), armL: -170, armR: -170, armOutL: 10, armOutR: 10, elbowL: 40, elbowR: 40, torsoPitch: -10 }],
    [0.38, { hipsY: 0.3, legL: 0, legR: 0, kneeL: 30, kneeR: 30, footL: 0, footR: 0, armL: -180, armR: -180, elbowL: 30, elbowR: 30, torsoPitch: -15, headPitch: -20 }, 'out'],
    [0.5, { ...squat(120), legOutL: 20, legOutR: 20, torsoPitch: 55, armL: -50, armR: -50, armOutL: 15, armOutR: 15, elbowL: 0, elbowR: 0, headPitch: -20 }, 'in'],
    [0.75, { torsoPitch: 50 }],
    [1, 'rest'],
  ));

// ------------------------------------------------------------------------- Sword and shield
c('sword-ready', 'Sword stance', 'Holds a sword ready in front, shifting weight lightly on bent knees.', ['sword', 'stance', 'knight', 'loop'],
  2, true, K([0, swordReady]), { prop: 'sword', waves: [wv('hipsY', 0.01, 2), wv('armR', 3, 1), wv('prop', 4, 1, 0.2), wv('torsoTurn', 3, 1)] });
c('sword-slash', 'Sword slash', 'Draws the sword back to the right and slashes it flat across to the left.', ['sword', 'slash', 'attack', 'knight'],
  0.8, false, seq(
    [0, swordReady],
    [0.3, { torsoTurn: -45, armR: -40, armOutR: 90, elbowR: 40, prop: -10, armL: -40, armOutL: 30 }],
    [0.5, { torsoTurn: 45, hipsTurn: 10, armR: -90, armOutR: -18, elbowR: 10, prop: 10, legL: -28, kneeL: 40, hipsY: -0.1 }, 'in'],
    [0.62, { torsoTurn: 55, armOutR: -20 }, 'out'],
    [1, swordReady],
  ), { prop: 'sword' });
c('sword-chop', 'Overhead chop', 'Raises the sword high over the head with both hands and chops straight down, stepping in.', ['sword', 'chop', 'axe', 'attack'],
  1.0, false, seq(
    [0, swordReady],
    [0.35, { armR: -175, armOutR: 10, elbowR: 70, armL: -170, armOutL: 0, elbowL: 80, torsoPitch: -12, prop: 30, headPitch: -5 }],
    [0.52, { armR: -70, elbowR: 5, armL: -75, elbowL: 15, torsoPitch: 30, legL: -40, kneeL: 55, hipsY: -0.15, prop: -40, headPitch: 10 }, 'in'],
    [0.7, { torsoPitch: 28 }],
    [1, swordReady],
  ), { prop: 'sword' });
c('sword-thrust', 'Sword thrust', 'Lunges forward and drives the point of the sword straight ahead.', ['sword', 'stab', 'lunge', 'fencing', 'attack'],
  0.8, false, seq(
    [0, swordReady],
    [0.25, { armR: -60, elbowR: 100, prop: -90, torsoTurn: -15 }],
    [0.45, { armR: -90, elbowR: 0, armOutR: 2, prop: -90, torsoTurn: 20, legL: -55, kneeL: 75, legR: 35, kneeR: 5, hipsY: -0.18, armL: 30, armOutL: 50, torsoPitch: 12 }, 'out'],
    [0.65, { torsoTurn: 18 }],
    [1, swordReady],
  ), { prop: 'sword' });
c('sword-block', 'Sword parry', 'Raises the sword crosswise above the head to block a blow, braced on bent knees.', ['sword', 'block', 'parry', 'defend'],
  0.8, false, seq(
    [0, swordReady],
    [0.3, { armR: -150, armOutR: 45, elbowR: 60, prop: 60, armL: -150, armOutL: 25, elbowL: 70, ...squat(40), legOutL: 10, legOutR: 10, headPitch: -10 }, 'out'],
    [0.4, { hipsY: squat(48).hipsY, kneeL: 48, kneeR: 48 }, 'out'],
    [0.7, {}],
    [1, swordReady],
  ), { prop: 'sword' });
c('sword-combo', 'Sword combo', 'Slash right to left, backhand slash, and a finishing thrust.', ['sword', 'combo', 'attack', 'knight'],
  1.6, false, seq(
    [0, swordReady],
    [0.15, { torsoTurn: -45, armR: -40, armOutR: 90, elbowR: 40, prop: -10 }],
    [0.28, { torsoTurn: 45, armR: -90, armOutR: -18, elbowR: 10, prop: 10, legL: -28, kneeL: 40, hipsY: -0.1 }, 'in'],
    [0.42, { torsoTurn: 50, armR: -80, armOutR: -20, elbowR: 70, prop: 20 }],
    [0.55, { torsoTurn: -35, armR: -80, armOutR: 85, elbowR: 10, prop: -10 }, 'in'],
    [0.68, { armR: -60, armOutR: 10, elbowR: 100, prop: -90, torsoTurn: -15 }],
    [0.8, { armR: -90, elbowR: 0, armOutR: 2, torsoTurn: 20, legL: -55, kneeL: 75, legR: 35, kneeR: 5, hipsY: -0.18 }, 'out'],
    [1, swordReady],
  ), { prop: 'sword' });
c('sword-spin', 'Spin slash', 'Spins a full turn with the sword held straight out, cutting all around.', ['sword', 'spin', 'whirlwind', 'attack'],
  1.0, false, seq(
    [0, swordReady],
    [0.15, { armR: -60, armOutR: 90, elbowR: 0, prop: -90, torsoTurn: -30, armL: -30, armOutL: 60, elbowL: 30 }],
    [0.7, { hipsTurn: 360, torsoTurn: 20 }, 'inOut'],
    [0.85, { ...swordReady, hipsTurn: 360, torsoTurn: 0 }],
    [0.985, {}],
    [1, { hipsTurn: 0 }, 'step'],
  ), { prop: 'sword' });
const shield: Pose = { ...squat(35), legL: -25, legR: 5, armL: -75, armOutL: 15, elbowL: 95, armTwistL: -50, torsoPitch: 15, headPitch: -5, armR: -30, armOutR: 20, elbowR: 70, hipsTurn: -10 };
c('shield-up', 'Shield block', 'Crouches behind a shield held up on the left arm, braced and peeking over it.', ['shield', 'block', 'defend', 'knight', 'loop'],
  1.5, true, K([0, shield]), { waves: [wv('hipsY', 0.008, 2), wv('headPitch', 3, 1)] });
c('shield-bash', 'Shield bash', 'Steps in and shoves the shield forward hard with the shoulder behind it.', ['shield', 'bash', 'push', 'knight', 'attack'],
  0.8, false, seq(
    [0, shield],
    [0.4, { armL: -88, elbowL: 50, armOutL: 5, torsoPitch: 22, torsoTurn: -15, legL: -45, kneeL: 55, legR: 25, kneeR: 10, hipsY: -0.12 }, 'out'],
    [0.7, { torsoPitch: 18 }],
    [1, shield],
  ));
c('block-arms', 'Cross-arm block', 'Throws both forearms up crossed in front of the face to block, then lowers them.', ['block', 'defend', 'guard'],
  0.8, false, seq(
    [0, 'rest'],
    [0.2, { armL: -95, armR: -95, armOutL: -18, armOutR: -18, elbowL: 95, elbowR: 95, armTwistL: -40, armTwistR: -40, ...squat(30), headPitch: 12, torsoPitch: 15 }, 'out'],
    [0.3, { hipsY: squat(38).hipsY, kneeL: 38, kneeR: 38 }],
    [0.65, {}],
    [1, 'rest'],
  ));

// ---------------------------------------------------------------------------- Hit reactions
c('hit-front', 'Hit from front', 'Rocks back from a hit to the front, steps back a little and recovers.', ['hit', 'hurt', 'damage', 'reaction', 'default'],
  0.6, false, seq(
    [0, 'rest'],
    [0.2, { torsoPitch: -25, headPitch: -22, armL: -50, armR: -50, armOutL: 40, armOutR: 40, elbowL: 30, elbowR: 30, legR: 18, kneeR: 15, hipsY: -0.04 }, 'out'],
    [0.5, { torsoPitch: -8, headPitch: -5, armL: -15, armR: -15, armOutL: 20, armOutR: 20, legR: 8 }],
    [1, 'rest'],
  ));
c('hit-back', 'Hit from behind', 'Jolts forward from a hit in the back, head whipping back, and catches itself with a step.', ['hit', 'hurt', 'damage', 'reaction', 'behind'],
  0.7, false, seq(
    [0, 'rest'],
    [0.2, { torsoPitch: 25, headPitch: -20, armL: 35, armR: 35, armOutL: 30, armOutR: 30, elbowL: 20, elbowR: 20, legL: -25, kneeL: 25, hipsY: -0.04, hipsPitch: 5 }, 'out'],
    [0.5, { torsoPitch: 8, headPitch: 0, armL: 10, armR: 10, hipsPitch: 0, legL: -10 }],
    [1, 'rest'],
  ));
const hitL = c('hit-left', 'Hit from left', 'Knocked sideways by a hit on its left side, bending away and stumbling.', ['hit', 'hurt', 'damage', 'reaction', 'side'],
  0.7, false, seq(
    [0, 'rest'],
    [0.2, { torsoRoll: -25, headRoll: -18, hipsX: -0.08, hipsRoll: -6, armOutL: 50, armOutR: 35, elbowL: 30, legOutR: 15, kneeL: 15, torsoTurn: -10 }, 'out'],
    [0.5, { torsoRoll: -8, headRoll: -5, hipsX: -0.03, armOutL: 20, armOutR: 15 }],
    [1, 'rest'],
  ));
FIGHT_CLIPS.push(mirrorClip(hitL, 'hit-right', 'Hit from right', 'Knocked sideways by a hit on its right side, bending away and stumbling.'));
c('hit-head', 'Hit to head', 'Head snaps back and to the side from a blow to the face; a hand goes up to it.', ['hit', 'hurt', 'punch', 'reaction', 'face'],
  0.9, false, seq(
    [0, 'rest'],
    [0.15, { headPitch: -35, headTurn: 30, headRoll: 10, torsoPitch: -12, armOutL: 30, armOutR: 30, hipsY: -0.03, kneeL: 12, kneeR: 12 }, 'out'],
    [0.45, { headPitch: 10, headTurn: 10, armR: -55, armOutR: 15, elbowR: 145, armTwistR: -20, torsoPitch: 8 }],
    [0.7, { headPitch: 5 }],
    [1, 'rest'],
  ));
c('hit-stomach', 'Hit to stomach', 'Doubles over clutching the stomach from a body blow, then straightens.', ['hit', 'hurt', 'oof', 'reaction', 'body'],
  1.2, false, seq(
    [0, 'rest'],
    [0.2, { ...squat(30), torsoPitch: 50, headPitch: 10, armL: -40, armR: -40, armOutL: -10, armOutR: -10, elbowL: 110, elbowR: 110 }, 'out'],
    [0.3, { torsoPitch: 52, legR: 18, kneeR: 25 }],
    [0.65, { torsoPitch: 40 }],
    [1, 'rest'],
  ));
c('knockdown', 'Knocked down', 'Blown off its feet backwards, lands flat on its back and lies there.', ['knockdown', 'fall', 'ko', 'reaction', 'defeat'],
  1.4, false, seq(
    [0, 'rest'],
    [0.12, { torsoPitch: -30, headPitch: -25, armL: -80, armR: -80, armOutL: 50, armOutR: 50, legR: 15, kneeR: 20 }, 'out'],
    [0.35, { hipsPitch: -50, hipsY: 0.05, legL: -40, legR: -30, kneeL: 30, kneeR: 40, torsoPitch: -10, armL: -120, armR: -120 }, 'out'],
    [0.55, { ...lieBack, legL: -10, legR: -5, kneeL: 15, kneeR: 25, torsoPitch: 0, armL: -150, armR: -150, armOutL: 60, armOutR: 60, elbowL: 20, elbowR: 20, headPitch: -10 }, 'in'],
    [0.65, { hipsY: -0.76, headPitch: 15 }, 'out'],
    [0.75, { hipsY: -0.82, headPitch: 5 }, 'bounce'],
    [1, { headPitch: 8 }],
  ));
c('get-up', 'Get up', 'From lying on its back, sits up, rolls onto one knee and stands.', ['get up', 'recover', 'stand up', 'reaction'],
  1.8, false, seq(
    [0, { ...lieBack, armL: -150, armR: -150, armOutL: 60, armOutR: 60, elbowL: 20, elbowR: 20 }],
    [0.3, { ...sitKneesUp, hipsPitch: 0, torsoPitch: 30, armL: 20, armR: 20, armOutL: 30, armOutR: 30, elbowL: 10, elbowR: 10, headPitch: 0 }],
    [0.55, { ...floorRise, hipsPitch: 0 }],
    [0.8, { ...squat(40), torsoPitch: 15, armL: -10, armR: 0, armOutR: 10, elbowL: 20, elbowR: 10 }],
    [1, 'rest'],
  ));
c('defeat', 'Defeated collapse', 'Staggers, sinks to the knees, then topples forward onto the ground.', ['defeat', 'lose', 'ko', 'death', 'collapse'],
  2.4, false, seq(
    [0, 'rest'],
    [0.15, { torsoPitch: 12, headPitch: 20, armOutL: 15, armOutR: 15, legL: -10, kneeL: 20, kneeR: 15, hipsY: -0.03 }],
    [0.4, { ...kneelBoth, torsoPitch: 10, headPitch: 30, armL: -5, armR: -5, armOutL: 5, armOutR: 5 }, 'in'],
    [0.55, { torsoPitch: 18 }],
    [0.78, { ...lieFront, hipsPitch: 85, hipsY: -0.78, legL: 0, legR: 0, kneeL: 10, kneeR: 10, footL: 0, footR: 0, torsoPitch: 0, armL: -20, armR: -10, armOutL: 40, armOutR: 30, elbowL: 30, elbowR: 30, headPitch: 0, headTurn: 50 }, 'in'],
    [0.86, { hipsY: -0.74 }, 'out'],
    [0.94, { hipsY: -0.8 }, 'in'],
    [1, {}],
  ));

// --------------------------------------------------------------------------- Taunts, power-ups
c('taunt', 'Come on!', 'Beckons the opponent with both hands, palms up, chin raised: bring it.', ['taunt', 'come on', 'provoke', 'fight'],
  1.6, false, seq(
    [0, 'rest'],
    [0.2, { armL: -60, armR: -60, armOutL: 20, armOutR: 20, elbowL: 40, elbowR: 40, armTwistL: 70, armTwistR: 70, headPitch: -12, torsoPitch: -5, legOutL: 10, legOutR: 10 }],
    [0.32, { elbowL: 110, elbowR: 110 }], [0.44, { elbowL: 40, elbowR: 40 }], [0.56, { elbowL: 110, elbowR: 110 }], [0.68, { elbowL: 40, elbowR: 40 }],
    [1, 'rest'],
  ));
c('chest-beat', 'Chest beat', 'Beats the chest with alternating fists like a gorilla, roaring up at the sky.', ['taunt', 'gorilla', 'strong', 'roar'],
  1.6, false, seq(
    [0, 'rest'],
    [0.15, { ...squat(25), legOutL: 15, legOutR: 15, torsoPitch: -10, headPitch: -25, armL: -45, armR: -45, armOutL: 20, armOutR: 20, elbowL: 130, elbowR: 130, armTwistL: -40, armTwistR: -40 }],
    [0.25, { armL: -30, elbowL: 115 }], [0.35, { armL: -45, elbowL: 130, armR: -30, elbowR: 115 }], [0.45, { armR: -45, elbowR: 130, armL: -30, elbowL: 115 }],
    [0.55, { armL: -45, elbowL: 130, armR: -30, elbowR: 115 }], [0.65, { armR: -45, elbowR: 130 }],
    [1, 'rest'],
  ));
c('power-up', 'Power up', 'Wide low stance, fists clenched at the hips, trembling as energy builds; screams to the sky.', ['power up', 'charge', 'energy', 'anime', 'loop'],
  1.5, true, K([0, { ...squat(50), legOutL: 22, legOutR: 22, armL: 25, armR: 25, armOutL: 30, armOutR: 30, elbowL: 95, elbowR: 95, armTwistL: -40, armTwistR: -40, torsoPitch: -12, headPitch: -22 }]),
  { waves: [wv('armOutL', 2, 12), wv('armOutR', 2, 12, 0.5), wv('torsoTurn', 1.5, 15), wv('hipsY', 0.006, 15), wv('headRoll', 1.5, 9)] });
c('shoulder-throw', 'Shoulder throw', 'Grabs the opponent\'s arm, turns its back in, bends forward and flips them over the shoulder.', ['throw', 'judo', 'grapple', 'attack'],
  1.4, false, seq(
    [0, 'rest'],
    [0.2, { armL: -90, armR: -85, armOutL: 10, armOutR: 15, elbowL: 40, elbowR: 60 }],
    [0.45, { hipsTurn: 170, ...squat(55), armL: -110, armR: -150, armOutL: -10, armOutR: 20, elbowL: 80, elbowR: 110, torsoPitch: 20 }],
    [0.65, { torsoPitch: 70, armL: -40, armR: -60, elbowL: 30, elbowR: 40, headPitch: 20 }, 'in'],
    [0.78, { torsoPitch: 50 }],
    [1, 'rest'],
  ));
