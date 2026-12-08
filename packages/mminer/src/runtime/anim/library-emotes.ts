/** Emotes: greetings, gestures and feelings shown with the whole body. One-shots start and end at rest. */
import type { AnimClip, Pose } from './clip';
import { armsCrossed, armsV, handBrowR, handChinR, handMouthR, handsEyes, handsHead, handsOnHips, handsTemples, palmsTogether, K, maker, mirrored, seq, spinEnd, squat, wv } from './library-kit';

export const EMOTE_CLIPS: AnimClip[] = [];
const c = maker('Emotes', EMOTE_CLIPS);

// Arm shapes (right arm unless named). With the arm raised to the side, a + twist makes the elbow bend upward.
const waveUpR: Pose = { armOutR: 98, armR: -15, armTwistR: 80, elbowR: 70 };
const handToMouthR: Pose = handMouthR;
const thumbsUpR: Pose = { armR: -60, armOutR: 12, elbowR: 90, armTwistR: 20 };
const pointR: Pose = { armR: -88, armOutR: 4, elbowR: 2 };
const chinR: Pose = handChinR;

const wave = c('wave-hello', 'Wave hello', 'Raises the right hand and waves it side to side with a friendly head tilt.', ['wave', 'hello', 'greet', 'default', 'friendly'],
  1.6, false, seq(
    [0, 'rest'],
    [0.18, { ...waveUpR, headRoll: -6, torsoRoll: 3 }, 'out'],
    [0.3, { elbowR: 45 }], [0.42, { elbowR: 95 }], [0.54, { elbowR: 45 }], [0.66, { elbowR: 95 }], [0.78, { elbowR: 60 }],
    [1, 'rest'],
  ));
mirrored(EMOTE_CLIPS, wave, 'wave-left', 'Wave with left hand', 'Waves hello with the left hand.');
c('wave-both', 'Big two-hand wave', 'Both arms high overhead, swaying wide from side to side; over here!', ['wave', 'hello', 'excited', 'attention'],
  2, true, K([0, { ...armsV, armOutL: 150, armOutR: 150, footL: -10, footR: -10, hipsY: 0.01, headPitch: -8 }]),
  { waves: [wv('armOutL', 22, 2), wv('armOutR', -22, 2), wv('torsoRoll', 8, 2), wv('hipsX', 0.02, 2)] });
c('wave-small', 'Little wave', 'A shy little wave with the hand near the shoulder.', ['wave', 'shy', 'hello', 'bye'],
  1.4, false, seq(
    [0, 'rest'],
    [0.2, { armR: -30, armOutR: 25, armTwistR: 60, elbowR: 125, headRoll: 8, headPitch: 8 }],
    [0.35, { armTwistR: 30 }], [0.5, { armTwistR: 75 }], [0.65, { armTwistR: 30 }], [0.78, { armTwistR: 60 }],
    [1, 'rest'],
  ));
c('cheer-jump', 'Cheer', 'Arms pumping overhead and little hops: yay!', ['cheer', 'happy', 'celebrate', 'default', 'loop'],
  0.9, true, K([0, { armL: -165, armR: -165, armOutL: 25, armOutR: 25, elbowL: 20, elbowR: 20, headPitch: -10, torsoPitch: -5 }]),
  { waves: [wv('hipsY', 0.1, 1, 0, true), wv('kneeL', 18, 1, 0.25, true), wv('kneeR', 18, 1, 0.25, true), wv('armL', 10, 2), wv('armR', 10, 2, 0.5), wv('footL', -15, 1, 0, true), wv('footR', -15, 1, 0, true)] });
const clapPose: Pose = { armL: -55, armR: -55, armOutL: -6, armOutR: -6, elbowL: 80, elbowR: 80, armTwistL: -35, armTwistR: -35 };
c('clap', 'Clap', 'Claps steadily in front of the chest with a happy bounce.', ['clap', 'applause', 'happy', 'loop'],
  0.5, true, K([0, clapPose]), { waves: [wv('armOutL', 10, 1, 0.25), wv('armOutR', 10, 1, 0.25), wv('hipsY', 0.01, 1, 0, true), wv('headPitch', 3, 1)] });
c('clap-slow', 'Slow clap', 'Three deliberate, slow claps: impressed, or sarcastic.', ['clap', 'sarcastic', 'impressed'],
  3, false, seq(
    [0, 'rest'], [0.12, { ...clapPose, armOutL: 8, armOutR: 8, headRoll: 5 }],
    [0.28, { armOutL: -8, armOutR: -8 }, 'in'], [0.42, { armOutL: 8, armOutR: 8 }],
    [0.56, { armOutL: -8, armOutR: -8 }, 'in'], [0.7, { armOutL: 8, armOutR: 8 }],
    [0.82, { armOutL: -8, armOutR: -8 }, 'in'],
    [1, 'rest'],
  ));
c('clap-overhead', 'Overhead clap', 'Claps with arms high over the head, getting the crowd going.', ['clap', 'crowd', 'concert', 'loop'],
  0.6, true, K([0, { armL: -165, armR: -165, armOutL: 12, armOutR: 12, elbowL: 25, elbowR: 25, headPitch: -12 }]),
  { waves: [wv('armOutL', 10, 1, 0.75), wv('armOutR', 10, 1, 0.75), wv('hipsY', 0.015, 1, 0, true)] });
c('thumbs-up', 'Thumbs up', 'Gives a confident thumbs up with a nod.', ['thumbs up', 'ok', 'good', 'approve'],
  1.4, false, seq([0, 'rest'], [0.25, { ...thumbsUpR, headPitch: 8, torsoPitch: -2 }, 'back'], [0.45, { headPitch: -4 }], [0.75, { headPitch: 0 }], [1, 'rest']));
c('thumbs-down', 'Thumbs down', 'Thumbs down with a disappointed head shake.', ['thumbs down', 'bad', 'boo', 'disapprove'],
  1.6, false, seq(
    [0, 'rest'], [0.25, { armR: -55, armOutR: 12, elbowR: 15, armTwistR: -60, headPitch: 8, torsoPitch: 4 }],
    [0.4, { headTurn: 15 }], [0.55, { headTurn: -15 }], [0.7, { headTurn: 10 }], [0.8, { headTurn: 0 }],
    [1, 'rest'],
  ));
c('point-forward', 'Point ahead', 'Points straight ahead with the right arm: look there!', ['point', 'look', 'there', 'show'],
  1.4, false, seq([0, 'rest'], [0.22, { ...pointR, torsoPitch: 4, headPitch: -4, legR: -10, kneeR: 10 }, 'out'], [0.7, { armR: -86 }], [1, 'rest']));
c('point-self', 'Point at self', 'Points at its own chest: who, me?', ['point', 'me', 'question', 'surprised'],
  1.5, false, seq([0, 'rest'], [0.25, { armR: -5, armOutR: -20, elbowR: 110, armTwistR: -50, headRoll: 10, headPitch: 6, torsoPitch: -4 }], [0.75, { headRoll: 6 }], [1, 'rest']));
c('shrug', 'Shrug', 'Palms up, head tilted: I don\'t know.', ['shrug', 'dunno', 'confused', 'whatever'],
  1.4, false, seq(
    [0, 'rest'],
    [0.3, { armOutL: 32, armOutR: 32, armL: -12, armR: -12, elbowL: 95, elbowR: 95, armTwistL: 60, armTwistR: 60, headRoll: 12, torsoPitch: -3 }, 'back'],
    [0.65, { headRoll: 10 }],
    [1, 'rest'],
  ));
c('facepalm', 'Facepalm', 'Drops the head into the right hand and shakes it slowly.', ['facepalm', 'embarrassed', 'oh no', 'fail'],
  2.2, false, seq(
    [0, 'rest'],
    [0.25, { armR: -70, armOutR: -15, elbowR: 128, armTwistR: -28, headPitch: 28, torsoPitch: 10 }, 'in'],
    [0.4, { headTurn: 10 }], [0.55, { headTurn: -10 }], [0.7, { headTurn: 6 }],
    [1, 'rest'],
  ));
c('laugh', 'Belly laugh', 'Laughs hard, leaning back with a hand on the belly, shoulders shaking.', ['laugh', 'funny', 'happy', 'loop'],
  1.2, true, K([0, { torsoPitch: -12, headPitch: -18, armL: -30, armOutL: 5, elbowL: 100, armTwistL: -50, armOutR: 18, elbowR: 25, kneeL: 6, kneeR: 6 }]),
  { waves: [wv('torsoPitch', 3, 6), wv('headPitch', 3, 6, 0.2), wv('hipsY', 0.006, 6), wv('torsoRoll', 4, 1)] });
c('laugh-point', 'Point and laugh', 'Points at someone and doubles over laughing.', ['laugh', 'tease', 'mock', 'funny'],
  2.4, false, seq(
    [0, 'rest'],
    [0.15, { ...pointR, headPitch: -5 }],
    [0.3, { torsoPitch: 30, headPitch: 10, armL: -30, armOutL: 5, elbowL: 100, armTwistL: -50, kneeL: 15, kneeR: 15, hipsY: -0.02 }],
    [0.4, { torsoPitch: 22 }], [0.5, { torsoPitch: 32 }], [0.6, { torsoPitch: 22 }], [0.7, { torsoPitch: 30 }],
    [1, 'rest'],
  ));
c('cry', 'Cry', 'Hands to the eyes, head down, shoulders shaking with sobs.', ['cry', 'sad', 'tears', 'loop'],
  1.6, true, K([0, { ...handsEyes, headPitch: 25, torsoPitch: 15, kneeL: 8, kneeR: 8 }]),
  { waves: [wv('torsoPitch', 3, 4), wv('headPitch', 2, 4, 0.2), wv('hipsY', 0.006, 4), wv('headTurn', 4, 1)] });
c('angry-stomp', 'Angry stomp', 'Stamps a foot down hard with fists clenched at the sides.', ['angry', 'tantrum', 'stomp', 'mad'],
  1.4, false, seq(
    [0, 'rest'],
    [0.25, { legR: -50, kneeR: 75, armOutL: 25, armOutR: 25, elbowL: 50, elbowR: 50, armL: 15, armR: 15, torsoPitch: 5, headPitch: 10 }],
    [0.35, { legR: 0, kneeR: 8, hipsY: -0.04, torsoPitch: 15, kneeL: 15 }, 'in'],
    [0.5, { hipsY: -0.02, torsoPitch: 12 }],
    [0.6, { legL: -45, kneeL: 70 }],
    [0.7, { legL: 0, kneeL: 8, hipsY: -0.04, torsoPitch: 15 }, 'in'],
    [1, 'rest'],
  ));
c('bow', 'Bow', 'A polite bow from the waist with the hands at the sides.', ['bow', 'polite', 'thanks', 'greet'],
  1.8, false, seq([0, 'rest'], [0.35, { torsoPitch: 45, headPitch: 15, armL: -10, armR: -10 }], [0.6, { torsoPitch: 46 }], [1, 'rest']));
c('bow-grand', 'Grand bow', 'A theatrical bow: one arm sweeps across the chest, the other out wide, foot back.', ['bow', 'theatre', 'fancy', 'thanks'],
  2.4, false, seq(
    [0, 'rest'],
    [0.25, { armOutL: 90, armOutR: 100, armL: -20, headPitch: -10 }],
    [0.5, { torsoPitch: 55, headPitch: 10, armR: -55, armOutR: -10, elbowR: 100, armTwistR: -50, armOutL: 70, armL: 20, legR: 25, kneeR: 25, kneeL: 15 }],
    [0.7, { torsoPitch: 56 }],
    [1, 'rest'],
  ));
c('salute', 'Salute', 'Stands straight and snaps a salute to the brow.', ['salute', 'military', 'respect', 'yes sir'],
  1.6, false, seq([0, 'rest'], [0.2, { ...handBrowR, headPitch: -4, legOutL: -2, legOutR: -2 }, 'out'], [0.75, { headPitch: -4 }], [1, 'rest']));
c('blow-kiss', 'Blow a kiss', 'Kisses the fingertips and sweeps the hand out toward someone.', ['kiss', 'love', 'flirt', 'bye'],
  1.6, false, seq([0, 'rest'], [0.3, { ...handToMouthR, headPitch: 5 }], [0.55, { armR: -110, elbowR: 10, armOutR: 20, armTwistR: 40, headPitch: -5, headRoll: 8 }, 'out'], [0.8, {}], [1, 'rest']));
c('fist-pump', 'Fist pump', 'Punches a fist into the air twice: yes!', ['victory', 'yes', 'win', 'celebrate'],
  1.4, false, seq(
    [0, 'rest'],
    [0.15, { armR: -30, elbowR: 130, armOutR: 15, kneeL: 15, kneeR: 15, hipsY: -0.03 }],
    [0.3, { armR: -170, elbowR: 0, armOutR: 15, kneeL: 0, kneeR: 0, hipsY: 0.02, headPitch: -12 }, 'out'],
    [0.45, { armR: -110, elbowR: 110 }],
    [0.6, { armR: -172, elbowR: 0 }, 'out'],
    [1, 'rest'],
  ));
c('victory-jump', 'Victory jump', 'Leaps up with both arms flung into a V.', ['victory', 'win', 'jump', 'celebrate'],
  1.2, false, seq(
    [0, 'rest'], [0.2, { ...squat(60), armL: 30, armR: 30 }],
    [0.42, { hipsY: 0.4, legL: -20, kneeL: 50, legR: 10, kneeR: 40, footL: -25, footR: -25, torsoPitch: -8, ...armsV, armL: 0, armR: 0, headPitch: -15 }, 'out'],
    [0.66, { ...squat(45), armOutL: 130, armOutR: 130, headPitch: -10 }, 'in'],
    [0.85, { ...squat(10), armOutL: 140, armOutR: 140 }],
    [1, 'rest'],
  ));
c('nod-yes', 'Nod yes', 'Nods the head a few times: yes.', ['nod', 'yes', 'agree'],
  1.2, false, seq([0, 'rest'], [0.2, { headPitch: 18 }], [0.38, { headPitch: -6 }], [0.56, { headPitch: 16 }], [0.74, { headPitch: -4 }], [1, 'rest']));
c('shake-no', 'Shake head no', 'Shakes the head side to side: no.', ['no', 'disagree', 'refuse'],
  1.2, false, seq([0, 'rest'], [0.16, { headTurn: 25 }], [0.34, { headTurn: -25 }], [0.52, { headTurn: 22 }], [0.7, { headTurn: -18 }], [1, 'rest']));
c('think', 'Think', 'Hand on the chin, other arm across the body, looking up and pondering.', ['think', 'hmm', 'ponder', 'loop'],
  4, true, seq(
    [0, { ...chinR, armL: -26, armOutL: -15, elbowL: 71, armTwistL: -75, headPitch: -10, headTurn: 12, headRoll: 6, hipsX: 0.02, kneeR: 8 }],
    [0.5, { headTurn: -10, headRoll: -4, headPitch: -14 }],
  ), { waves: [wv('armTwistR', 6, 4)] });
c('cover-eyes', 'Cover eyes', 'Covers the eyes with both hands, then peeks out: peekaboo!', ['peekaboo', 'scared', 'shy', 'hide'],
  2.2, false, seq(
    [0, 'rest'],
    [0.2, { ...handsEyes, headPitch: 10 }],
    [0.6, { armOutL: 10, armOutR: 10, elbowL: 105, elbowR: 105, headPitch: -2 }, 'back'],
    [0.75, {}],
    [1, 'rest'],
  ));
c('celebrate-spin', 'Celebration spin', 'Spins around on the spot with arms out wide, laughing.', ['spin', 'happy', 'celebrate', 'twirl'],
  1.6, false, seq(
    [0, 'rest'],
    [0.15, { armOutL: 80, armOutR: 80, headPitch: -10, footL: -10, footR: -10, hipsY: 0.02 }],
    [0.8, { hipsTurn: 360, headRoll: 8 }, 'inOut'],
    [0.9, { hipsTurn: 360, armOutL: 30, armOutR: 30, headRoll: 0, footL: 0, footR: 0, hipsY: 0 }],
    ...spinEnd(),
  ));
c('heart-hands', 'Heart hands', 'Makes a big heart shape with both arms over the head.', ['love', 'heart', 'cute', 'thanks'],
  2, false, seq([0, 'rest'], [0.25, { armOutL: 135, armOutR: 135, armL: -15, armR: -15, armTwistL: 85, armTwistR: 85, elbowL: 95, elbowR: 95, headRoll: 8 }], [0.5, { headRoll: -8 }], [0.75, { headRoll: 6 }], [1, 'rest']));
c('hands-on-head', 'Oh no!', 'Grabs the head with both hands in shock.', ['oh no', 'shock', 'mistake', 'disbelief'],
  1.8, false, seq([0, 'rest'], [0.2, { ...handsHead, torsoPitch: -8, headPitch: -8, hipsY: -0.02, kneeL: 8, kneeR: 8 }, 'back'],
    [0.45, { headTurn: 12 }], [0.6, { headTurn: -12 }], [0.75, { headTurn: 0 }], [1, 'rest']));
c('come-here', 'Come here', 'Beckons with a curling hand: come over here.', ['beckon', 'call', 'come'],
  1.6, false, seq([0, 'rest'], [0.2, { armR: -65, armOutR: 15, elbowR: 40, armTwistR: 60, headRoll: 6 }], [0.35, { elbowR: 110 }], [0.5, { elbowR: 40 }], [0.65, { elbowR: 110 }], [0.78, { elbowR: 50 }], [1, 'rest']));
c('stop-hand', 'Stop!', 'Holds a flat palm out firmly: stop right there.', ['stop', 'halt', 'wait', 'no'],
  1.4, false, seq([0, 'rest'], [0.2, { armR: -85, elbowR: 25, armOutR: 5, armTwistR: -10, torsoPitch: -4, legR: 12, kneeR: 10 }, 'back'], [0.75, {}], [1, 'rest']));
c('shush', 'Shush', 'Finger to the lips: quiet!', ['quiet', 'shh', 'secret', 'silence'],
  1.6, false, seq([0, 'rest'], [0.25, { ...handMouthR, torsoPitch: 6, headPitch: 4 }], [0.75, { headTurn: 8 }], [1, 'rest']));
c('flex', 'Flex muscles', 'Pumps up both biceps in a strongman pose.', ['strong', 'muscle', 'flex', 'proud'],
  1.8, false, seq([0, 'rest'], [0.25, { armOutL: 90, armOutR: 90, armTwistL: 80, armTwistR: 80, elbowL: 115, elbowR: 115, legOutL: 12, legOutR: 12, torsoPitch: -4 }, 'back'],
    [0.45, { elbowL: 130, elbowR: 130, hipsY: -0.02 }], [0.6, { elbowL: 112, elbowR: 112, hipsY: 0 }], [0.75, { elbowL: 130, elbowR: 130 }], [1, 'rest']));
c('dab', 'Dab', 'Drops the head into the bent left elbow while the right arm shoots out and up.', ['dab', 'dance', 'meme', 'cool'],
  1.2, false, seq([0, 'rest'], [0.2, { armL: -95, armOutL: 40, elbowL: 145, armTwistL: -20, armOutR: 140, armR: -25, elbowR: 0, headPitch: 30, headTurn: 25, torsoRoll: -6, torsoTurn: 10 }, 'out'], [0.7, {}], [1, 'rest']));
c('knee-slide', 'Knee slide celebration', 'Drops to the knees sliding forward, arms flung wide and head back.', ['celebrate', 'goal', 'football', 'victory'],
  2.4, false, seq(
    [0, 'rest'],
    [0.15, { legL: -30, kneeL: 30, legR: 20, kneeR: 40, armL: 20, armR: -30, elbowL: 80, elbowR: 80 }],
    [0.3, { hipsY: -0.47, legL: 4, legR: 4, kneeL: 92, kneeR: 92, footL: -50, footR: -50, hipsPitch: -10, torsoPitch: -20, armOutL: 120, armOutR: 120, armL: 0, armR: 0, elbowL: 10, elbowR: 10, headPitch: -25 }, 'out'],
    [0.7, { torsoPitch: -24 }],
    [0.85, { ...squat(70), hipsPitch: 0, torsoPitch: 20, armOutL: 20, armOutR: 20, headPitch: 0 }],
    [1, 'rest'],
  ));
c('cheer-poms', 'Pom-pom cheer', 'Cheerleader shakes: arms punch up and out in turn, with a hop.', ['cheerleader', 'cheer', 'pom-pom', 'loop'],
  1.2, true, seq(
    [0, { armOutL: 150, armOutR: 150, armL: -10, armR: -10, elbowL: 8, elbowR: 8, hipsY: 0.03 }],
    [0.25, { armOutL: 50, armOutR: 50, armL: 0, armR: 0, elbowL: 120, elbowR: 120, hipsY: -0.04, kneeL: 20, kneeR: 20 }],
    [0.5, { armOutL: 100, armOutR: 20, armL: -10, armR: -60, elbowL: 8, elbowR: 8, hipsY: 0.03, kneeL: 0, kneeR: 0 }],
    [0.75, { armOutL: 50, armOutR: 50, armL: 0, armR: 0, elbowL: 120, elbowR: 120, hipsY: -0.04, kneeL: 20, kneeR: 20 }],
  ), { waves: [wv('elbowL', 6, 8), wv('elbowR', 6, 8, 0.5)] });
c('rock-on', 'Rock on', 'Throws up rock horns with both hands and headbangs.', ['rock', 'metal', 'music', 'loop'],
  1, true, K([0, { armR: -150, armOutR: 30, elbowR: 30, armL: -60, armOutL: 15, elbowL: 90, legOutL: 15, legOutR: 15, hipsY: -0.04, kneeL: 15, kneeR: 15 }]),
  { waves: [wv('headPitch', 22, 2), wv('torsoPitch', 8, 2, 0.1), wv('armR', 8, 2)] });
c('peace-sign', 'Peace sign', 'Holds up a peace sign beside the face with a head tilt and a little lean.', ['peace', 'photo', 'cute', 'pose'],
  1.6, false, seq([0, 'rest'], [0.25, { armR: -95, armOutR: 35, armTwistR: 75, elbowR: 100, headRoll: -12, torsoRoll: -4, hipsX: 0.02, kneeL: 10 }, 'back'], [0.75, {}], [1, 'rest']));
c('ta-da', 'Ta-da!', 'Presents with both arms flung open wide, up on the toes.', ['ta-da', 'present', 'reveal', 'magic'],
  1.4, false, seq([0, 'rest'], [0.15, { ...squat(20), armL: -20, armR: -20, armOutL: -10, armOutR: -10, elbowL: 60, elbowR: 60 }],
    [0.35, { hipsY: 0.03, legL: 0, legR: 0, kneeL: 0, kneeR: 0, footL: -18, footR: -18, armOutL: 115, armOutR: 115, armL: -25, armR: -25, elbowL: 5, elbowR: 5, torsoPitch: -6, headPitch: -10 }, 'out'],
    [0.75, {}], [1, 'rest']));
c('finger-guns', 'Finger guns', 'Points both finger guns forward with a wink-and-click flick.', ['cool', 'point', 'you', 'smooth'],
  1.4, false, seq([0, 'rest'], [0.25, { armL: -80, armR: -80, armOutL: 10, armOutR: 10, elbowL: 15, elbowR: 15, torsoTurn: 10, headRoll: 8 }, 'back'],
    [0.4, { elbowL: 40, elbowR: 40 }, 'out'], [0.5, { elbowL: 15, elbowR: 15 }], [0.75, {}], [1, 'rest']));
c('hug', 'Big hug', 'Opens the arms wide, then wraps them around someone and rocks.', ['hug', 'love', 'friend', 'comfort'],
  2.4, false, seq([0, 'rest'], [0.2, { armOutL: 80, armOutR: 80, armL: -40, armR: -40, elbowL: 15, elbowR: 15, headPitch: -5 }],
    [0.4, { armOutL: 10, armOutR: 10, armL: -80, armR: -80, elbowL: 90, elbowR: 90, armTwistL: -60, armTwistR: -60, headRoll: 10, torsoPitch: 6 }],
    [0.55, { torsoRoll: 6, hipsX: 0.02 }], [0.7, { torsoRoll: -6, hipsX: -0.02 }], [0.82, { torsoRoll: 0, hipsX: 0 }], [1, 'rest']));
c('high-five', 'High five', 'Raises the right hand high and slaps it forward.', ['high five', 'team', 'friend', 'celebrate'],
  1.0, false, seq([0, 'rest'], [0.3, { armR: -160, armOutR: 25, elbowR: 25, torsoTurn: -10 }], [0.45, { armR: -125, elbowR: 5, torsoTurn: 10, torsoPitch: 6 }, 'in'], [0.6, {}], [1, 'rest']));
c('fist-bump', 'Fist bump', 'Pulls the fist back and bumps it forward.', ['fist bump', 'friend', 'respect'],
  1.0, false, seq([0, 'rest'], [0.3, { armR: -60, elbowR: 100, armOutR: 10, torsoTurn: -8 }], [0.5, { armR: -88, elbowR: 10, torsoTurn: 8, torsoPitch: 4 }, 'out'], [0.7, {}], [1, 'rest']));
c('yes-pull', 'Yes! pull', 'Yanks a fist down from the shoulder while a knee comes up: yesss!', ['yes', 'win', 'celebrate', 'victory'],
  1.2, false, seq([0, 'rest'], [0.2, { armR: -110, elbowR: 140, armOutR: 15, headPitch: -8 }],
    [0.4, { armR: -15, elbowR: 125, legL: -45, kneeL: 65, torsoPitch: 15, headPitch: 10, hipsY: -0.02 }, 'out'], [0.7, {}], [1, 'rest']));
c('namaste', 'Namaste', 'Presses the palms together in front of the chest and bows the head.', ['namaste', 'thanks', 'calm', 'greet'],
  2, false, seq([0, 'rest'], [0.25, { ...palmsTogether }],
    [0.45, { headPitch: 22, torsoPitch: 14 }], [0.7, { headPitch: 2, torsoPitch: 0 }], [1, 'rest']));
c('raise-hand', 'Raise hand', 'Shoots a hand straight up: me! I know!', ['question', 'me', 'school', 'volunteer'],
  1.8, false, seq([0, 'rest'], [0.2, { armR: -175, armOutR: 8, elbowR: 5, footL: -10, footR: -10, hipsY: 0.01, headPitch: -5, torsoRoll: -3 }, 'back'],
    [0.4, { armOutR: 15 }], [0.55, { armOutR: 3 }], [0.7, { armOutR: 12 }], [1, 'rest']));
c('pout', 'Huff and turn away', 'Folds the arms, lifts the chin and turns away in a huff.', ['pout', 'sulk', 'hmph', 'annoyed'],
  2, false, seq([0, 'rest'], [0.3, { ...armsCrossed, hipsTurn: -35, headTurn: -20, headPitch: -12, torsoPitch: -4 }, 'back'], [0.75, { headPitch: -10 }], [1, 'rest']));
c('mind-blown', 'Mind blown', 'Hands at the temples, then flung outwards: mind blown!', ['mind blown', 'wow', 'amazed', 'surprised'],
  1.8, false, seq([0, 'rest'], [0.25, { ...handsTemples }],
    [0.45, { armL: -20, armR: -20, armTwistL: 0, armTwistR: 0, armOutL: 150, armOutR: 150, elbowL: 5, elbowR: 5, torsoPitch: -12, headPitch: -15, hipsY: 0.02 }, 'out'], [0.7, {}], [1, 'rest']));
c('hands-on-hips-nod', 'Proud nod', 'Plants hands on hips and gives a satisfied nod.', ['proud', 'satisfied', 'job done'],
  1.8, false, seq([0, 'rest'], [0.25, { ...handsOnHips, torsoPitch: -5 }], [0.45, { headPitch: 14 }], [0.6, { headPitch: -6 }], [0.8, { headPitch: 0 }], [1, 'rest']));
c('excited-jumps', 'Excited bouncing', 'Bounces up and down with fists tight by the chin, can\'t contain the excitement.', ['excited', 'happy', 'squee', 'loop'],
  0.6, true, K([0, { armL: -50, armR: -50, armOutL: -5, armOutR: -5, elbowL: 135, elbowR: 135, headPitch: -6 }]),
  { waves: [wv('hipsY', 0.08, 1, 0, true), wv('footL', -20, 1, 0, true), wv('footR', -20, 1, 0, true), wv('kneeL', 10, 1, 0.25, true), wv('kneeR', 10, 1, 0.25, true), wv('headRoll', 5, 1)] });
c('bored-wait', 'Check the time', 'Taps the wrist, looks around and sighs: what\'s taking so long?', ['wait', 'impatient', 'time', 'bored'],
  2.6, false, seq([0, 'rest'], [0.2, { armL: -55, armOutL: 5, elbowL: 90, armTwistL: -40, armR: -45, elbowR: 110, armOutR: -5, headPitch: 25 }],
    [0.3, { elbowR: 100 }], [0.38, { elbowR: 112 }], [0.46, { elbowR: 100 }],
    [0.65, { armL: 0, elbowL: 10, armR: 0, elbowR: 10, armTwistL: 0, headPitch: -5, headTurn: 30, torsoPitch: -4 }],
    [0.82, { headTurn: 0, torsoPitch: 6, headPitch: 10 }], [1, 'rest']));
