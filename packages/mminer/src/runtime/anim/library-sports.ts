/**
 * Sports moves (right-handed). Throws follow Muybridge's "man throwing a ball" plate (wide stance,
 * throwing arm cocked back and low, front arm reaching, stride, whip through, finish folded over
 * the front leg); kicks follow his drop-kick plate (kicking leg drawn back with the knee bent ~90,
 * swung through to near horizontal, torso leaning back, opposite arm forward); bat and racket
 * swings use the ~90 deg hip-and-chest rotation of his baseball batting plate.
 */
import type { AnimClip, Pose } from './clip';
import { gait, K, kneelR, lieFront, maker, ready, seq, squat, wv } from './library-kit';

export const SPORT_CLIPS: AnimClip[] = [];
const c = maker('Sports', SPORT_CLIPS);

// ---------------------------------------------------------------------------------------- Soccer
c('kick', 'Kick ball', 'Plants the left foot and swings the right leg through the ball, arms out for balance.', ['kick', 'soccer', 'football', 'ball'],
  1.0, false, seq(
    [0, 'rest'],
    [0.3, { legR: 35, kneeR: 95, footR: -25, legL: -10, kneeL: 25, armL: -60, armOutL: 45, armR: 20, armOutR: 30, torsoPitch: 8, headPitch: 15, hipsY: -0.04 }],
    [0.48, { legR: -75, kneeR: 8, footR: -30, kneeL: 15, torsoPitch: -12, armL: -40, armOutL: 70, armR: 30, armOutR: 40, headPitch: 10 }, 'in'],
    [0.62, { legR: -85, kneeR: 15, torsoPitch: -15 }, 'out'],
    [0.85, { legR: -10, kneeR: 20, footR: 0, torsoPitch: 2, armL: -10, armOutL: 20, armR: 0, armOutR: 15, headPitch: 0 }],
    [1, 'rest'],
  ));
c('kick-power', 'Power shot', 'A long run-up stride and a full-power strike, the body following through off the ground.', ['kick', 'soccer', 'shot', 'goal'],
  1.3, false, seq(
    [0, { legL: -25, kneeL: 15, legR: 25, kneeR: 30, armL: 25, armR: -30, elbowL: 60, elbowR: 60, torsoPitch: 8 }],
    [0.3, { legL: -15, kneeL: 30, legR: 45, kneeR: 110, footR: -30, armL: -70, armOutL: 60, armR: 30, armOutR: 40, elbowL: 20, elbowR: 20, torsoPitch: 10, torsoTurn: -15, hipsY: -0.06, headPitch: 15 }],
    [0.45, { legR: -90, kneeR: 5, kneeL: 15, footL: -20, torsoPitch: -18, torsoTurn: 15, armL: -30, armOutL: 80, armR: 40, armOutR: 50, hipsY: 0.04 }, 'in'],
    [0.6, { legR: -100, kneeR: 15, hipsY: 0.08, torsoPitch: -20 }, 'out'],
    [0.8, { legR: -20, kneeR: 30, footR: 0, hipsY: -0.02, torsoPitch: 5, torsoTurn: 0, armL: 0, armOutL: 25, armR: 0, armOutR: 20, headPitch: 0, footL: 0 }],
    [1, 'rest'],
  ));
c('header', 'Header', 'Springs up, arches back, then snaps the forehead forward into the ball.', ['header', 'soccer', 'ball', 'jump'],
  1.0, false, seq(
    [0, 'rest'], [0.2, { ...squat(45), armOutL: 30, armOutR: 30, elbowL: 40, elbowR: 40 }],
    [0.42, { hipsY: 0.3, legL: 0, legR: 0, kneeL: 20, kneeR: 30, footL: -25, footR: -25, torsoPitch: -22, headPitch: -30, armOutL: 50, armOutR: 50 }, 'out'],
    [0.55, { torsoPitch: 22, headPitch: 25 }, 'in'],
    [0.75, { ...squat(40), headPitch: 5, armOutL: 25, armOutR: 25 }, 'in'],
    [1, 'rest'],
  ));
{
  const g = gait({ dur: 0.7, stride: 22, legBias: -6, knee: 75, kneeContact: 15, kneeSupport: 30, kneePush: 20, arm: 22, bob: 0.04, bobPhase: 0.9, foot: 14, twist: 6, flight: 0.1,
    base: { elbowL: 70, elbowR: 70, armOutL: 15, armOutR: 15, torsoPitch: 14, headPitch: 18, hipsY: -0.06 } });
  c('dribble-soccer', 'Dribble ball', 'Jogs with the head down, nudging the ball along with little touches of the feet.', ['dribble', 'soccer', 'ball', 'run', 'locomotion'],
    0.7, true, g.keys, { waves: g.waves, speed: 2.6 });
}
c('throw-in', 'Throw-in', 'Holds the ball behind the head with both hands, arches and throws it forward.', ['throw', 'soccer', 'two hands'],
  1.2, false, seq(
    [0, 'rest'],
    [0.35, { armL: -175, armR: -175, armOutL: 15, armOutR: 15, elbowL: 110, elbowR: 110, torsoPitch: -22, headPitch: -10, legL: -25, kneeL: 15, legR: 10, kneeR: 15 }],
    [0.52, { armL: -110, armR: -110, elbowL: 5, elbowR: 5, torsoPitch: 25, headPitch: 5 }, 'in'],
    [0.75, { armL: -60, armR: -60, torsoPitch: 15 }],
    [1, 'rest'],
  ));
c('goalie-ready', 'Goalkeeper ready', 'Wide crouched stance with hands up and open, bouncing side to side.', ['goalkeeper', 'soccer', 'ready', 'defend'],
  1.2, true, K([0, { ...squat(45), legOutL: 18, legOutR: 18, armL: -45, armR: -45, armOutL: 40, armOutR: 40, elbowL: 70, elbowR: 70, torsoPitch: 18, headPitch: -15 }]),
  { waves: [wv('hipsX', 0.04, 1), wv('hipsY', 0.02, 2, 0, true)] });
c('goalie-dive', 'Goalkeeper dive', 'Launches sideways to its right with both arms stretched to save a shot, lands on the side and gets up.', ['dive', 'goalkeeper', 'soccer', 'save'],
  1.8, false, seq(
    [0, { ...squat(45), legOutL: 18, legOutR: 18, armL: -45, armR: -45, armOutL: 40, armOutR: 40, elbowL: 70, elbowR: 70, torsoPitch: 18 }],
    [0.12, { ...squat(60), legOutL: 25, legOutR: 10, hipsX: 0.05 }],
    [0.3, { hipsRoll: -70, hipsX: -0.45, hipsY: 0.1, legL: 0, legR: 0, kneeL: 10, kneeR: 15, legOutL: 10, legOutR: 5, torsoPitch: 0, armL: -10, armR: -10, armOutL: 165, armOutR: 160, elbowL: 5, elbowR: 5, headRoll: -10 }, 'out'],
    [0.45, { hipsRoll: -85, hipsY: -0.6, hipsX: -0.55 }, 'in'],
    [0.65, { hipsRoll: -80, armOutL: 120, armOutR: 140, elbowL: 40, elbowR: 40 }],
    [0.85, { ...squat(80), hipsRoll: 0, hipsX: -0.1, legOutL: 10, legOutR: 10, armOutL: 20, armOutR: 20, armL: -30, armR: -30, torsoPitch: 30, headRoll: 0 }],
    [1, 'rest'],
  ));
c('dive-reach', 'Diving reach', 'Lunges far forward with both arms stretched out to reach a low ball, then pushes back up.', ['dive', 'lunge', 'reach', 'save', 'default'],
  0.8, false, seq(
    [0, 'rest'],
    [0.4, { torsoPitch: 72, hipsPitch: 22, hipsY: -0.17, armL: -120, armR: -120, armOutL: 20, armOutR: 20, elbowL: 10, elbowR: 10, legL: -45, kneeL: 35, legR: -15, kneeR: 65, footR: -25, headPitch: -35 }, 'out'],
    [0.6, { torsoPitch: 70 }],
    [1, 'rest'],
  ));
c('juggle', 'Keepy-uppy', 'Keeps a ball in the air with gentle alternate knee and foot touches, eyes on the ball.', ['juggle', 'soccer', 'skill', 'ball', 'loop'],
  1.4, true, seq(
    [0, { legL: -55, kneeL: 70, footL: 10, kneeR: 12, armOutL: 35, armOutR: 35, elbowL: 30, elbowR: 30, headPitch: 30, torsoPitch: 6, hipsY: -0.02 }],
    [0.25, { legL: 0, kneeL: 10, footL: 0, legR: -30, kneeR: 40, footR: 15 }],
    [0.5, { legR: -55, kneeR: 70, footR: 10, kneeL: 12, legL: 0 }],
    [0.75, { legR: 0, kneeR: 10, footR: 0, legL: -30, kneeL: 40, footL: 15 }],
  ));
c('bicycle-kick', 'Bicycle kick', 'Throws itself backwards into the air and scissors the right leg over its head, landing on its back.', ['kick', 'soccer', 'acrobatic', 'goal'],
  2.0, false, seq(
    [0, 'rest'],
    [0.12, { ...squat(50), armOutL: 30, armOutR: 30 }],
    [0.3, { hipsY: 0.45, hipsPitch: -65, legL: -60, kneeL: 40, legR: -30, kneeR: 20, armOutL: 80, armOutR: 80, torsoPitch: 0, headPitch: 20 }, 'out'],
    [0.42, { hipsPitch: -80, legR: -125, kneeR: 5, footR: -20, legL: -20, kneeL: 30 }, 'in'],
    [0.55, { hipsY: -0.8, hipsPitch: -88, legR: -60, kneeR: 20, legL: -40, armOutL: 70, armOutR: 70 }, 'in'],
    [0.7, { headPitch: 25 }],
    [0.85, { ...squat(100), hipsPitch: 0, torsoPitch: 40, armOutL: 20, armOutR: 20, armL: -50, armR: -50, headPitch: 0 }],
    [1, 'rest'],
  ));

// ------------------------------------------------------------------------------------ Basketball
c('dribble-basketball', 'Basketball dribble', 'Low stance bouncing the ball with the right hand, eyes up.', ['basketball', 'dribble', 'ball', 'loop'],
  0.6, true, K([0, { ...squat(35), torsoPitch: 18, headPitch: -15, armR: -40, armOutR: 18, elbowR: 60, armL: -40, armOutL: 30, elbowL: 80 }]),
  { waves: [wv('elbowR', 25, 1), wv('armR', 12, 1, 0.1), wv('hipsY', 0.01, 1)] });
c('shoot-hoop', 'Jump shot', 'Rises with the ball above the forehead and flicks it toward the hoop.', ['basketball', 'shoot', 'jump', 'score'],
  1.4, false, seq(
    [0, 'rest'],
    [0.2, { ...squat(55), armL: -60, armR: -60, elbowL: 120, elbowR: 120, armOutL: 5, armOutR: 15 }],
    [0.42, { hipsY: 0.35, legL: 0, legR: 0, kneeL: 10, kneeR: 10, footL: -30, footR: -30, torsoPitch: -2, armR: -150, elbowR: 95, armOutR: 15, armL: -140, elbowL: 100, armOutL: -5, headPitch: -15 }, 'out'],
    [0.55, { armR: -165, elbowR: 10, armL: -120, elbowL: 60 }, 'out'],
    [0.75, { ...squat(40), armR: -130, armL: -60 }, 'in'],
    [1, 'rest'],
  ));
c('dunk', 'Slam dunk', 'Leaps high off one foot carrying the ball up and slams it down through the hoop.', ['basketball', 'dunk', 'jump', 'slam'],
  1.6, false, seq(
    [0, { legL: -25, kneeL: 15, legR: 25, kneeR: 30, armR: -60, elbowR: 100, armL: -60, elbowL: 100, torsoPitch: 10 }],
    [0.2, { ...squat(60), armR: 20, armL: 20, elbowL: 20, elbowR: 20, torsoPitch: 30 }],
    [0.4, { hipsY: 0.95, legL: 10, kneeL: 20, footL: -30, legR: -70, kneeR: 90, footR: -20, torsoPitch: -6, armR: -178, elbowR: 15, armOutR: 10, armL: -120, elbowL: 30, armOutL: 30, headPitch: -20 }, 'out'],
    [0.5, { armR: -110, elbowR: 30, torsoPitch: 15, hipsY: 1.0 }, 'in'],
    [0.75, { ...squat(70), armR: -60, armL: -60, elbowR: 30, elbowL: 30, armOutL: 25, armOutR: 25, headPitch: 0, footL: 20, footR: 20 }, 'in'],
    [1, 'rest'],
  ));
c('pass-chest', 'Chest pass', 'Steps in and snaps the ball out from the chest with both hands.', ['basketball', 'pass', 'ball', 'team'],
  0.9, false, seq(
    [0, 'rest'],
    [0.3, { armL: -50, armR: -50, armOutL: 10, armOutR: 10, elbowL: 120, elbowR: 120, armTwistL: -30, armTwistR: -30, ...squat(20) }],
    [0.5, { armL: -88, armR: -88, elbowL: 0, elbowR: 0, armTwistL: 40, armTwistR: 40, legL: -25, kneeL: 25, torsoPitch: 10 }, 'out'],
    [0.75, { armL: -80, armR: -80 }],
    [1, 'rest'],
  ));

// -------------------------------------------------------------------------------- Baseball etc.
c('throw', 'Overhand throw', 'Winds up with the arm back, strides, whips the ball overhand and follows through over the front leg.', ['throw', 'baseball', 'pitch', 'ball'],
  1.3, false, seq(
    [0, 'rest'],
    [0.3, { hipsTurn: -35, legOutL: 12, legOutR: 14, kneeR: 25, legL: -10, armR: 55, armOutR: 55, elbowR: 85, armTwistR: 60, armL: -85, armOutL: 20, elbowL: 15, torsoTurn: -20, torsoPitch: -5, hipsY: -0.04 }],
    [0.48, { hipsTurn: -10, legL: -40, kneeL: 25, legR: 15, kneeR: 20, armR: -60, armOutR: 85, elbowR: 95, armTwistR: 80, armL: -30, armOutL: 40, elbowL: 60, torsoTurn: 10, hipsY: -0.1 }],
    [0.58, { hipsTurn: 10, armR: -120, armOutR: 45, elbowR: 25, armTwistR: 20, torsoTurn: 40, torsoPitch: 20, armL: 10, armOutL: 30 }, 'in'],
    [0.72, { armR: -40, armOutR: -20, elbowR: 20, torsoTurn: 45, torsoPitch: 38, legR: 30, kneeR: 50, legL: -25, kneeL: 40, headPitch: -20 }, 'out'],
    [0.88, { ...ready(15), hipsTurn: 0, armR: 0, armOutR: 10, elbowR: 20, armTwistR: 0, armL: 0, armOutL: 10, elbowL: 15, torsoTurn: 0, headPitch: 0, legOutL: 6, legOutR: 6 }],
    [1, 'rest'],
  ));
const batSet: Pose = { legOutL: 20, legOutR: 20, kneeL: 20, kneeR: 20, hipsY: -0.06, torsoPitch: 15, torsoTurn: -30, armR: -55, armOutR: 50, elbowR: 120, armL: -60, armOutL: -18, elbowL: 110, headTurn: 35, prop: 40 };
c('bat-swing', 'Bat swing', 'Batting stance with the bat by the right shoulder, steps in and swings level through, finishing over the left shoulder.', ['baseball', 'bat', 'swing', 'hit', 'cricket'],
  1.1, false, seq(
    [0, 'rest'], [0.2, batSet],
    [0.35, { legOutL: 26, legL: -10, kneeL: 15, torsoTurn: -40, armOutR: 55 }],
    [0.52, { torsoTurn: 50, hipsTurn: 30, armR: -88, armOutR: -15, elbowR: 10, armL: -90, armOutL: 30, elbowL: 5, footR: -25, kneeR: 30, prop: -60, headTurn: 25 }, 'in'],
    [0.7, { torsoTurn: 72, hipsTurn: 40, armL: -110, armOutL: 70, elbowL: 120, armR: -115, armOutR: -20, elbowR: 100, prop: -120, headTurn: 0 }, 'out'],
    [0.88, { ...ready(15), legOutL: 10, legOutR: 10, torsoTurn: 0, hipsTurn: 0, armL: 0, armOutL: 10, elbowL: 10, armR: 0, armOutR: 10, elbowR: 10, prop: 0, footR: 0 }],
    [1, 'rest'],
  ), { prop: 'bat' });
c('catch', 'Catch', 'Reaches both hands out in front, catches and pulls the ball into the chest.', ['catch', 'ball', 'baseball', 'receive'],
  1.0, false, seq(
    [0, 'rest'],
    [0.3, { armL: -80, armR: -80, armOutL: 8, armOutR: 8, elbowL: 20, elbowR: 20, armTwistL: 40, armTwistR: 40, ...ready(18), torsoPitch: 6 }],
    [0.48, { armL: -60, armR: -60, elbowL: 110, elbowR: 110, armTwistL: -30, armTwistR: -30, ...ready(28), torsoPitch: 12 }, 'out'],
    [0.75, { armL: -45, armR: -45 }],
    [1, 'rest'],
  ));
c('catch-high', 'Jump catch', 'Leaps with both hands high to snag a ball out of the air and brings it down.', ['catch', 'jump', 'ball', 'rebound'],
  1.2, false, seq(
    [0, 'rest'], [0.2, { ...squat(55), armL: 20, armR: 20 }],
    [0.42, { hipsY: 0.45, legL: -20, kneeL: 40, legR: 0, kneeR: 20, footL: -25, footR: -25, armL: -175, armR: -175, armOutL: 8, armOutR: 8, elbowL: 10, elbowR: 10, torsoPitch: -5, headPitch: -25 }, 'out'],
    [0.6, { armL: -90, armR: -90, elbowL: 100, elbowR: 100, hipsY: 0.3 }, 'in'],
    [0.78, { ...squat(50), armL: -50, armR: -50, elbowL: 110, elbowR: 110, headPitch: 5 }, 'in'],
    [1, 'rest'],
  ));

// ---------------------------------------------------------------------------------------- Tennis
const racketReady: Pose = { ...ready(28), torsoPitch: 15, armR: -40, armOutR: 10, elbowR: 70, armL: -40, armOutL: -10, elbowL: 80, prop: -20 };
c('tennis-ready', 'Tennis ready', 'Ready position with the racket in front, split-stepping on the toes.', ['tennis', 'racket', 'ready', 'loop', 'badminton'],
  0.8, true, K([0, racketReady]), { prop: 'racket', waves: [wv('hipsY', 0.03, 1, 0, true), wv('footL', -10, 1, 0, true), wv('footR', -10, 1, 0, true), wv('hipsX', 0.01, 1)] });
c('tennis-forehand', 'Forehand', 'Turns side-on with the racket back, then swings low to high across the body.', ['tennis', 'racket', 'swing', 'forehand', 'default'],
  0.9, false, seq(
    [0, racketReady],
    [0.35, { torsoTurn: -50, hipsTurn: -20, armR: 30, armOutR: 45, elbowR: 30, armL: -80, armOutL: -5, elbowL: 10, prop: -40, headTurn: 30 }],
    [0.55, { torsoTurn: 25, hipsTurn: 10, armR: -80, armOutR: 40, elbowR: 15, prop: 20, headTurn: 10 }, 'in'],
    [0.72, { torsoTurn: 50, hipsTurn: 20, armR: -140, armOutR: -15, elbowR: 95, armL: -10, armOutL: 25, prop: 50, headTurn: 0, footR: -20 }, 'out'],
    [1, racketReady],
  ), { prop: 'racket' });
c('tennis-backhand', 'Backhand', 'Turns the other way with the racket across the body and swings out to the right.', ['tennis', 'racket', 'swing', 'backhand'],
  0.9, false, seq(
    [0, racketReady],
    [0.35, { torsoTurn: 50, hipsTurn: 20, armR: -45, armOutR: -20, elbowR: 60, armL: -50, armOutL: -10, elbowL: 80, prop: 40, headTurn: -35 }],
    [0.55, { torsoTurn: -10, hipsTurn: 0, armR: -90, armOutR: 70, elbowR: 5, armL: 10, armOutL: 30, elbowL: 20, prop: -10, headTurn: -15 }, 'in'],
    [0.72, { torsoTurn: -30, armR: -130, armOutR: 110, elbowR: 10, prop: -40, headTurn: 0 }, 'out'],
    [1, racketReady],
  ), { prop: 'racket' });
c('tennis-serve', 'Tennis serve', 'Tosses the ball high, arches into the trophy pose and reaches up to hit, landing inside.', ['tennis', 'racket', 'serve'],
  1.5, false, seq(
    [0, { hipsTurn: -30, legL: -10, legR: 10, armR: -40, elbowR: 60, armL: -60, elbowL: 20, prop: -10 }],
    [0.3, { armL: -175, elbowL: 0, armOutL: 5, armR: 30, armOutR: 40, elbowR: 30, kneeL: 15, kneeR: 15 }],
    [0.5, { armR: -30, armOutR: 95, elbowR: 120, armTwistR: 70, torsoPitch: -18, kneeL: 35, kneeR: 35, hipsY: -0.07, headPitch: -35, prop: -80 }],
    [0.62, { armR: -178, armOutR: 15, elbowR: 0, armTwistR: 0, torsoPitch: -5, kneeL: 0, kneeR: 0, footL: -30, footR: -30, hipsY: 0.12, headPitch: -30, prop: 10 }, 'in'],
    [0.78, { armR: -30, armOutR: -18, elbowR: 30, armL: -30, elbowL: 40, torsoPitch: 30, hipsTurn: 0, legR: -30, kneeR: 30, hipsY: -0.04, footL: 0, footR: 0, headPitch: 0, prop: 40 }, 'out'],
    [1, racketReady],
  ), { prop: 'racket' });
c('tennis-smash', 'Overhead smash', 'Tracks a high ball with the left hand, jumps and smashes it down hard.', ['tennis', 'racket', 'smash', 'badminton', 'default'],
  0.9, false, seq(
    [0, racketReady],
    [0.35, { hipsTurn: -25, armL: -160, elbowL: 10, armOutL: 10, armR: -40, armOutR: 90, elbowR: 120, armTwistR: 70, torsoPitch: -18, hipsY: 0.15, legL: 0, legR: 0, kneeL: 20, kneeR: 30, footL: -25, footR: -25, headPitch: -30, prop: -90 }, 'out'],
    [0.5, { armR: -175, armOutR: 10, elbowR: 5, armTwistR: 0, torsoPitch: 15, hipsY: 0.25, prop: 0 }, 'in'],
    [0.65, { armR: -50, armOutR: -20, elbowR: 25, armL: -40, torsoPitch: 38, hipsY: 0.05, headPitch: 5, prop: 60 }, 'out'],
    [0.8, { ...racketReady, hipsTurn: 0 }],
    [1, racketReady],
  ), { prop: 'racket' });

// ---------------------------------------------------------------------------------------- Golf
const address: Pose = { legOutL: 12, legOutR: 12, kneeL: 18, kneeR: 18, hipsY: -0.03, torsoPitch: 35, armL: -32, armR: -28, armOutL: -12, armOutR: -14, elbowL: 5, elbowR: 15, headPitch: 15, prop: 0 };
c('golf-swing', 'Golf swing', 'Addresses the ball, coils into a full backswing and drives through to a high finish.', ['golf', 'club', 'swing', 'drive'],
  2.0, false, seq(
    [0, 'rest'], [0.15, address],
    [0.45, { torsoTurn: -72, hipsTurn: -30, armL: -100, armOutL: -20, elbowL: 5, armR: -70, armOutR: 25, elbowR: 95, kneeL: 25, footL: -10, prop: -90, headTurn: 30 }],
    [0.56, { ...address, hipsTurn: 15, torsoTurn: 10, headTurn: 0, kneeR: 25 }, 'in'],
    [0.7, { torsoTurn: 78, hipsTurn: 45, torsoPitch: 8, armL: -140, armOutL: 55, elbowL: 95, armR: -130, armOutR: -20, elbowR: 40, footR: -35, kneeR: 30, legR: 8, prop: 90, headTurn: -40, headPitch: -5 }, 'out'],
    [0.85, { torsoTurn: 75 }],
    [1, 'rest'],
  ), { prop: 'bat' });
c('golf-putt', 'Putt', 'Bent over the ball, rocks the shoulders in a small pendulum stroke and watches it roll.', ['golf', 'club', 'putt', 'calm'],
  2.0, false, seq(
    [0, 'rest'], [0.15, { ...address, torsoPitch: 40, kneeL: 15, kneeR: 15, armL: -25, armR: -22, elbowL: 25, elbowR: 30 }],
    [0.4, { torsoRoll: -8, armL: -15, armR: -12, prop: -15 }],
    [0.55, { torsoRoll: 8, armL: -38, armR: -35, prop: 15 }, 'in'],
    [0.75, { headTurn: -30, headPitch: 5 }],
    [1, 'rest'],
  ), { prop: 'bat' });

// ----------------------------------------------------------------------------------- Volleyball
c('volleyball-spike', 'Volleyball spike', 'Jumps with both arms swinging up, cocks the right arm behind the head and whips it down.', ['volleyball', 'spike', 'jump', 'attack'],
  1.3, false, seq(
    [0, 'rest'], [0.2, { ...squat(70), armL: 50, armR: 50, torsoPitch: 30 }],
    [0.4, { hipsY: 0.6, legL: 10, legR: 10, kneeL: 40, kneeR: 40, footL: -30, footR: -30, torsoPitch: -15, armL: -160, elbowL: 10, armR: -150, armOutR: 40, elbowR: 110, armTwistR: 50, headPitch: -25 }, 'out'],
    [0.52, { armR: -70, armOutR: 15, elbowR: 0, armTwistR: 0, armL: -40, torsoPitch: 30, hipsY: 0.55 }, 'in'],
    [0.75, { ...squat(60), armR: -20, armL: -20, headPitch: 0 }, 'in'],
    [1, 'rest'],
  ));
c('volleyball-bump', 'Bump pass', 'Low stance, arms locked together in front, lifts the ball with the legs.', ['volleyball', 'bump', 'pass', 'dig'],
  1.0, false, seq(
    [0, 'rest'],
    [0.3, { ...squat(70), legOutL: 15, legOutR: 15, armL: -45, armR: -45, armOutL: -15, armOutR: -15, elbowL: 0, elbowR: 0, armTwistL: 60, armTwistR: 60, torsoPitch: 25 }],
    [0.5, { ...squat(25), legOutL: 12, legOutR: 12, armL: -65, armR: -65, torsoPitch: 10, headPitch: -10 }, 'out'],
    [1, 'rest'],
  ));
c('volleyball-set', 'Set pass', 'Hands up above the forehead, pushes the ball up with fingertips and legs together.', ['volleyball', 'set', 'pass'],
  1.0, false, seq(
    [0, 'rest'],
    [0.3, { ...squat(40), armL: -150, armR: -150, armOutL: 28, armOutR: 28, elbowL: 110, elbowR: 110, headPitch: -25 }],
    [0.5, { hipsY: 0.02, legL: 0, legR: 0, kneeL: 0, kneeR: 0, footL: -15, footR: -15, torsoPitch: 0, armL: -175, armR: -175, armOutL: 12, armOutR: 12, elbowL: 10, elbowR: 10 }, 'out'],
    [1, 'rest'],
  ));

// ---------------------------------------------------------------------------------- Throwing etc.
c('bowl', 'Bowling', 'Swings the ball back, slides into a deep lunge and releases it low with the arm following through high.', ['bowling', 'ball', 'roll'],
  1.8, false, seq(
    [0, 'rest'],
    [0.25, { armR: -50, elbowR: 30, armL: -40, elbowL: 40, legR: -20, kneeR: 15, torsoPitch: 10 }],
    [0.5, { armR: 60, elbowR: 0, armL: -20, armOutL: 60, legL: -30, kneeL: 30, legR: 20, kneeR: 20, torsoPitch: 25 }],
    [0.68, { armR: -40, legL: -45, kneeL: 90, footL: 20, legR: 40, kneeR: 10, legOutR: -10, footR: -40, torsoPitch: 42, hipsY: -0.3, armOutL: 75, armL: 0, headPitch: -20 }, 'in'],
    [0.82, { armR: -150, elbowR: 20, torsoPitch: 30, headPitch: -15 }, 'out'],
    [1, 'rest'],
  ));
c('cricket-bowl', 'Cricket bowl', 'Side-on delivery stride: front arm points high, bowling arm wheels over straight and follows through.', ['cricket', 'bowl', 'throw', 'ball'],
  1.5, false, seq(
    [0, 'rest'],
    [0.25, { hipsTurn: -50, legL: -25, kneeL: 20, legR: 15, kneeR: 25, armL: -170, armOutL: 10, armR: 40, armOutR: 30, elbowL: 10, torsoPitch: -10, headTurn: 40 }],
    [0.45, { armR: -20, armOutR: 170, armL: -60, armOutL: 40, torsoPitch: 0 }],
    [0.58, { hipsTurn: 0, armR: -110, armOutR: 60, torsoPitch: 30, headTurn: 0, legL: -20, kneeL: 15 }, 'in'],
    [0.75, { armR: -20, armOutR: -15, armL: 20, armOutL: 20, torsoPitch: 40, legR: 20, kneeR: 50, legL: -15, kneeL: 30 }, 'out'],
    [1, 'rest'],
  ));
c('javelin', 'Javelin throw', 'Carries the javelin back at full arm\'s length, plants and launches it up and out.', ['javelin', 'athletics', 'throw', 'spear'],
  1.6, false, seq(
    [0, { armR: -150, elbowR: 90, armOutR: 30, armL: -40, elbowL: 60 }],
    [0.3, { hipsTurn: -45, armR: 60, armOutR: 40, elbowR: 5, armTwistR: 40, armL: -90, armOutL: 10, elbowL: 20, torsoPitch: -15, legL: -30, kneeL: 10, legR: 20, kneeR: 35, headTurn: 40 }],
    [0.5, { hipsTurn: 0, torsoPitch: 15, armR: -150, armOutR: 25, elbowR: 30, armL: 20, armOutL: 30, headTurn: 0, legL: -35, kneeL: 15 }, 'in'],
    [0.65, { armR: -60, armOutR: -10, elbowR: 10, torsoPitch: 35, legR: 25, kneeR: 50, headPitch: -15 }, 'out'],
    [1, 'rest'],
  ));
c('shot-put', 'Shot put', 'Tucks the shot against the neck, coils low on the back leg and drives it up and out.', ['shot put', 'athletics', 'throw', 'heavy'],
  1.6, false, seq(
    [0, 'rest'],
    [0.25, { armR: -30, armOutR: 80, elbowR: 145, armTwistR: 60, armL: -90, armOutL: 30, elbowL: 20, hipsTurn: -60, torsoTurn: -15, ...squat(60), legOutL: 15, legOutR: 10, torsoPitch: 30 }],
    [0.5, { hipsTurn: 10, torsoTurn: 30, legL: 0, legR: 0, kneeL: 10, kneeR: 5, footR: -30, hipsY: 0.05, torsoPitch: -5, armR: -130, armOutR: 40, elbowR: 5, armL: 10, armOutL: 60, headPitch: -20 }, 'in'],
    [0.7, { hipsY: 0, torsoPitch: 15, armR: -60, armOutR: 20, legR: -20, kneeR: 30, footR: 0, headPitch: 0 }, 'out'],
    [1, 'rest'],
  ));
c('archery', 'Draw and shoot bow', 'Stands side-on, raises the bow arm, draws the string back to the cheek, aims, and lets go.', ['archery', 'bow', 'arrow', 'aim', 'shoot'],
  2.6, false, seq(
    [0, 'rest'],
    [0.2, { hipsTurn: -75, headTurn: 72, legOutL: 12, legOutR: 12, armOutL: 88, armL: -5, elbowL: 5, armOutR: 85, armR: -10, elbowR: 30 }],
    [0.45, { armOutR: 90, armR: -5, elbowR: 150, armTwistR: -30, torsoRoll: -3 }],
    [0.7, { headPitch: 3 }],
    [0.74, { armOutR: 100, elbowR: 120, armR: 15 }, 'out'],
    [0.85, { armOutL: 85 }],
    [1, 'rest'],
  ));
c('hockey-shot', 'Slap shot', 'Hockey stick raised high behind, then slammed down through the puck with a big follow-through.', ['hockey', 'stick', 'shot', 'ice'],
  1.3, false, seq(
    [0, { ...address, torsoPitch: 30 }],
    [0.35, { torsoTurn: -60, hipsTurn: -25, armL: -120, armOutL: -20, elbowL: 30, armR: -80, armOutR: 30, elbowR: 90, prop: -110, legOutR: 20, kneeR: 35 }],
    [0.5, { ...address, torsoPitch: 38, hipsTurn: 15, torsoTurn: 15 }, 'in'],
    [0.68, { torsoTurn: 55, hipsTurn: 30, armL: -110, armOutL: 40, elbowL: 40, armR: -100, armOutR: -20, elbowR: 20, prop: 70, torsoPitch: 20, footR: -20 }, 'out'],
    [1, 'rest'],
  ), { prop: 'bat' });

// ----------------------------------------------------------------------------- Board & winter
c('skate', 'Ice skating', 'Long gliding strokes pushing out to the side, arms swinging gently across.', ['skate', 'ice', 'winter', 'glide', 'locomotion'],
  1.6, true, [
    { t: 0, pose: { ...squat(40), torsoPitch: 30, legR: 15, kneeR: 0, legOutR: 28, hipsX: 0.06, hipsRoll: 6, armL: 30, armR: -50, armOutL: 15, armOutR: -5, elbowL: 20, elbowR: 30, torsoTurn: 8 } },
    { t: 0.5, pose: { ...squat(40), torsoPitch: 30, legL: 15, kneeL: 0, legOutL: 28, hipsX: -0.06, hipsRoll: -6, armR: 30, armL: -50, armOutR: 15, armOutL: -5, elbowL: 30, elbowR: 20, torsoTurn: -8 } },
    { t: 1, pose: { ...squat(40), torsoPitch: 30, legR: 15, kneeR: 0, legOutR: 28, hipsX: 0.06, hipsRoll: 6, armL: 30, armR: -50, armOutL: 15, armOutR: -5, elbowL: 20, elbowR: 30, torsoTurn: 8 } },
  ], { speed: 4 });
c('ski-tuck', 'Ski tuck', 'Downhill racing tuck: knees deep, chest low on the thighs, poles tucked under the arms.', ['ski', 'snow', 'winter', 'speed', 'loop'],
  2, true, K([0, { ...squat(95, 0.1), legOutL: 6, legOutR: 6, torsoPitch: 58, headPitch: -40, armL: -60, armR: -60, armOutL: 10, armOutR: 10, elbowL: 110, elbowR: 110, armTwistL: -20, armTwistR: -20 }]),
  { waves: [wv('hipsY', 0.01, 2), wv('hipsRoll', 2, 1)], speed: 15 });
c('ski-slalom', 'Ski slalom', 'Carves left and right with knees and hips rolling into each turn, planting a pole each time.', ['ski', 'snow', 'winter', 'turn', 'loop'],
  1.6, true, K([0, { ...squat(45), legOutL: 6, legOutR: 6, torsoPitch: 22, armL: -40, armR: -40, armOutL: 25, armOutR: 25, elbowL: 50, elbowR: 50, headPitch: -15 }]),
  { waves: [wv('hipsRoll', 16, 1), wv('hipsX', -0.08, 1), wv('torsoRoll', -14, 1), wv('kneeL', 12, 1), wv('kneeR', -12, 1), wv('armL', 15, 1, 0.5), wv('armR', 15, 1)], speed: 10 });

// --------------------------------------------------------------------------------- Training
c('boxing-jab', 'Boxing jab', 'From a guard, snaps the lead left fist straight out and back.', ['boxing', 'jab', 'punch', 'quick'],
  0.5, false, seq(
    [0, 'rest'],
    [0.25, { hipsTurn: -20, torsoTurn: 10, hipsY: -0.04, legL: -14, legR: 12, kneeL: 22, kneeR: 18, armL: -60, armR: -49, armOutL: -10, armOutR: 0, armTwistR: -30, elbowL: 112, elbowR: 123, headPitch: 8, torsoPitch: 6 }],
    [0.45, { armL: -88, elbowL: 5, armOutL: 5, torsoTurn: -15, headPitch: 10 }, 'out'],
    [0.7, { armL: -60, elbowL: 112, armOutL: -10, torsoTurn: 10 }],
    [1, 'rest'],
  ));
c('jump-rope', 'Jump rope', 'Small quick hops on the toes while the wrists turn the rope.', ['jump rope', 'skipping', 'exercise', 'boxing', 'loop'],
  0.5, true, K([0, { armL: -15, armR: -15, armOutL: 28, armOutR: 28, elbowL: 50, elbowR: 50, footL: -15, footR: -15 }]),
  { waves: [wv('hipsY', 0.06, 1, 0, true), wv('kneeL', 8, 1, 0.25, true), wv('kneeR', 8, 1, 0.25, true), wv('armOutL', 6, 1, 0.25), wv('armOutR', 6, 1, 0.25), wv('armL', 8, 1), wv('armR', 8, 1)] });
c('weightlift', 'Clean and press', 'Squats to grab a barbell, pulls it to the shoulders, presses it overhead and drops it.', ['weights', 'gym', 'strong', 'barbell'],
  3.2, false, seq(
    [0, 'rest'],
    [0.15, { ...squat(110), torsoPitch: 45, armL: -45, armR: -45, armOutL: 8, armOutR: 8, headPitch: -25 }],
    [0.32, { hipsY: 0, legL: 0, legR: 0, kneeL: 5, kneeR: 5, footL: -10, footR: -10, torsoPitch: -5, armL: -40, armR: -40, armOutL: 25, armOutR: 25, elbowL: 145, elbowR: 145, armTwistL: 60, armTwistR: 60, headPitch: 0 }, 'out'],
    [0.42, { ...squat(30), torsoPitch: -5 }],
    [0.55, { hipsY: 0, legL: 0, legR: 0, kneeL: 0, kneeR: 0, footL: 0, footR: 0, armL: -175, armR: -175, armOutL: 18, armOutR: 18, elbowL: 5, elbowR: 5, legOutL: 10, legOutR: 10 }, 'out'],
    [0.75, { armL: -172, armR: -172 }],
    [0.85, { armL: -30, armR: -30, armOutL: 20, armOutR: 20, elbowL: 20, elbowR: 20, ...squat(30) }, 'in'],
    [1, 'rest'],
  ));
c('pushups', 'Push-ups', 'Straight-body push-ups on the floor, lowering the chest and pressing back up.', ['exercise', 'push-up', 'gym', 'floor', 'loop'],
  1.4, true, [
    { t: 0, pose: { ...lieFront, hipsPitch: 75, hipsY: -0.52, armL: -75, armR: -75, armOutL: 20, armOutR: 20, elbowL: 0, elbowR: 0, footL: -40, footR: -40, headPitch: -20 } },
    { t: 0.5, pose: { ...lieFront, hipsPitch: 84, hipsY: -0.72, armL: -45, armR: -45, armOutL: 50, armOutR: 50, elbowL: 95, elbowR: 95, armTwistL: -40, armTwistR: -40, footL: -40, footR: -40, headPitch: -25 } },
    { t: 1, pose: { ...lieFront, hipsPitch: 75, hipsY: -0.52, armL: -75, armR: -75, armOutL: 20, armOutR: 20, elbowL: 0, elbowR: 0, footL: -40, footR: -40, headPitch: -20 } },
  ]);
c('sprint-start', 'Sprint start', 'Crouched in the blocks, rises to "set", then explodes out driving the arms.', ['sprint', 'race', 'start', 'athletics'],
  1.6, false, seq(
    [0, { ...kneelR, torsoPitch: 60, armL: -75, armR: -75, armOutL: 8, armOutR: 8, elbowL: 0, elbowR: 0, headPitch: -10 }],
    [0.35, { hipsY: -0.3, legL: -70, kneeL: 95, legR: -20, kneeR: 120, footR: -30, torsoPitch: 70, hipsPitch: 10 }],
    [0.5, { hipsY: -0.05, hipsPitch: 20, legL: 20, kneeL: 5, footL: -35, legR: -70, kneeR: 100, torsoPitch: 30, armL: 50, armR: -80, elbowL: 60, elbowR: 85, headPitch: -20 }, 'out'],
    [0.7, { hipsPitch: 10, legL: -60, kneeL: 90, legR: 25, kneeR: 15, footR: -30, footL: 0, armL: -80, armR: 50, torsoPitch: 22 }],
    [1, { hipsPitch: 0, legL: -30, kneeL: 15, legR: 22, kneeR: 30, footR: 0, armL: 30, armR: -40, elbowL: 85, elbowR: 85, torsoPitch: 12, hipsY: -0.06, headPitch: -4 }],
  ), { speed: 4 });
c('hurdle', 'Hurdle', 'Clears a hurdle in stride: lead leg straight out, trail leg tucked to the side, chest dipped low.', ['hurdle', 'athletics', 'run', 'jump'],
  0.8, false, seq(
    [0, { legL: -30, kneeL: 12, legR: 22, kneeR: 30, armL: 30, armR: -40, elbowL: 85, elbowR: 85, torsoPitch: 10, hipsY: -0.05 }],
    [0.25, { legL: -70, kneeL: 70, legR: 25, kneeR: 5, footR: -30, armR: -80, armL: 30, torsoPitch: 25, hipsY: 0.05 }, 'out'],
    [0.5, { legL: -88, kneeL: 5, footL: 0, legR: -10, legOutR: 55, kneeR: 100, armR: -100, elbowR: 30, armL: 45, armOutL: 30, torsoPitch: 42, hipsY: 0.3 }, 'out'],
    [0.75, { legL: -10, kneeL: 15, legOutR: 20, legR: -60, kneeR: 80, armR: -20, armL: 0, torsoPitch: 20, hipsY: 0.02 }, 'in'],
    [1, { legL: 22, kneeL: 30, legR: -30, kneeR: 12, legOutR: 0, armL: -40, armR: 30, elbowR: 85, elbowL: 85, armOutL: 8, torsoPitch: 10, hipsY: -0.05 }],
  ), { speed: 7 });
