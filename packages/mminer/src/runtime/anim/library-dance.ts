/**
 * Dance moves. Loops are one or two bars (beat = duration / beats); a bounce wave with `cycles`
 * whole numbers keeps them seamless, so the engine can stretch the duration to a song's tempo.
 */
import type { AnimClip, Pose } from './clip';
import { armsV, cycle, K, maker, mirror, seq, spinEnd, squat, wv } from './library-kit';

export const DANCE_CLIPS: AnimClip[] = [];
const c = maker('Dance', DANCE_CLIPS);

/** Bounce on every beat: knees give at the beat, body rises between. */
const bounce = (beats: number, size = 0.03, knee = 10) => [
  wv('hipsY', -size, beats / 2, 0, true), wv('kneeL', knee, beats / 2, 0, true), wv('kneeR', knee, beats / 2, 0, true),
];

const stepR: Pose = { hipsX: -0.05, hipsRoll: -3, legOutR: 12, legOutL: 2, kneeL: 12, torsoRoll: 3 };

c('dance-bounce', 'Groove bounce', 'The basic party groove: bouncing on the beat with loose shoulders and nodding head.', ['dance', 'party', 'easy', 'groove'],
  2, true, K([0, { armOutL: 12, armOutR: 12, elbowL: 50, elbowR: 50, armL: -15, armR: -15 }]),
  { waves: [...bounce(4), wv('headPitch', 6, 2), wv('torsoTurn', 8, 1), wv('armL', 10, 2), wv('armR', 10, 2, 0.5)] });
c('dance-two-step', 'Two-step', 'Steps side to side, tapping the free foot in, with a snap of the fingers each step.', ['dance', 'step', 'easy', 'side'],
  2, true, cycle([
    { ...stepR, armL: -30, armR: -30, elbowL: 80, elbowR: 80, armOutL: 20, armOutR: 20 },
    { legOutL: -4, legOutR: 4, kneeL: 25, footL: -20, hipsY: -0.03, armL: -40, armR: -40, elbowL: 100, elbowR: 100, armOutL: 10, armOutR: 10 },
    { ...mirror(stepR), armL: -30, armR: -30, elbowL: 80, elbowR: 80, armOutL: 20, armOutR: 20 },
    { legOutL: 4, legOutR: -4, kneeR: 25, footR: -20, hipsY: -0.03, armL: -40, armR: -40, elbowL: 100, elbowR: 100, armOutL: 10, armOutR: 10 },
  ]), { waves: [wv('headRoll', 5, 1)] });
c('dance-sway', 'Arms-up sway', 'Both arms up, swaying slowly from side to side like at a concert.', ['dance', 'slow', 'concert', 'sway'],
  3, true, cycle([
    { ...armsV, armOutL: 150, armOutR: 140, hipsX: 0.04, hipsRoll: 4, torsoRoll: -10, headRoll: -8, kneeR: 10 },
    { ...armsV, armOutL: 140, armOutR: 150, hipsX: -0.04, hipsRoll: -4, torsoRoll: 10, headRoll: 8, kneeL: 10 },
  ]));
c('dance-robot', 'The robot', 'Jerky mechanical arm hits and head clicks on every beat.', ['dance', 'robot', 'popping', 'retro'],
  2, true, seq(
    [0, { armL: 0, armR: -90, elbowL: 90, elbowR: 90, armOutL: 5, armOutR: 5, headTurn: 0, torsoTurn: 0, hipsY: -0.02, kneeL: 10, kneeR: 10 }],
    [0.25, { armL: -90, armR: 0, headTurn: 30, torsoTurn: 10 }, 'step'],
    [0.5, { armL: -90, armR: -90, elbowL: 0, elbowR: 0, headTurn: 0, torsoTurn: 0 }, 'step'],
    [0.75, { armL: 0, armR: 0, elbowL: 90, elbowR: 90, headTurn: -30, torsoTurn: -10 }, 'step'],
    [1, { armL: 0, armR: -90, elbowL: 90, elbowR: 90, headTurn: 0, torsoTurn: 0 }, 'step'],
  ));
c('dance-moonwalk', 'Moonwalk', 'Glides backwards: one heel up, the flat foot slides back, then they swap.', ['dance', 'moonwalk', 'pop', 'glide', 'backwards'],
  1.4, true, cycle([
    { legL: -6, kneeL: 30, footL: -40, legR: 8, kneeR: 0, footR: 0, armL: -10, armR: 10, elbowL: 40, elbowR: 40, torsoPitch: 4, headPitch: 4 },
    { legL: 0, kneeL: 15, footL: -20, legR: 0, kneeR: 15, footR: -20, armL: 0, armR: 0, elbowL: 40, elbowR: 40, torsoPitch: 4, headPitch: 4 },
    { legR: -6, kneeR: 30, footR: -40, legL: 8, kneeL: 0, footL: 0, armR: -10, armL: 10, elbowL: 40, elbowR: 40, torsoPitch: 4, headPitch: 4 },
    { legL: 0, kneeL: 15, footL: -20, legR: 0, kneeR: 15, footR: -20, armL: 0, armR: 0, elbowL: 40, elbowR: 40, torsoPitch: 4, headPitch: 4 },
  ], 'linear'), { speed: 0.6 });
c('dance-floss', 'Floss', 'Swings straight arms side to side, one in front and one behind, while the hips go the other way.', ['dance', 'floss', 'meme', 'kids'],
  0.8, true, cycle([
    { armOutL: 30, armOutR: -15, armL: 25, armR: -25, elbowL: 0, elbowR: 0, hipsX: -0.05, hipsRoll: -6 },
    { armOutL: 5, armOutR: 5, armL: 0, armR: 0, hipsX: 0, hipsRoll: 0 },
    { armOutL: -15, armOutR: 30, armL: -25, armR: 25, elbowL: 0, elbowR: 0, hipsX: 0.05, hipsRoll: 6 },
    { armOutL: 5, armOutR: 5, armL: 0, armR: 0, hipsX: 0, hipsRoll: 0 },
  ], 'linear'));
c('dance-disco-point', 'Disco point', 'Points up across the body to the sky, then down to the floor, hips swinging: pure seventies.', ['dance', 'disco', 'retro', '70s'],
  2, true, cycle([
    { armR: -150, armOutR: 50, elbowR: 0, armOutL: 50, armL: 10, elbowL: 110, armTwistL: -70, hipsX: 0.05, hipsRoll: 5, headTurn: -25, headPitch: -15, kneeL: 15, legOutR: 10 },
    { armR: 0, armOutR: 15, armTwistR: 0, elbowR: 0, armOutL: 50, armL: 10, elbowL: 110, armTwistL: -70, hipsX: -0.05, hipsRoll: -5, headTurn: 25, headPitch: 15, kneeR: 15, legOutL: 10, torsoRoll: 8 },
  ]));
c('dance-arm-sequence', 'Arm sequence', 'A party line dance of arm moves: out, palms up, to the shoulders, to the head, to the hips, and a hip wiggle.', ['dance', 'party', 'line dance', 'sequence'],
  4, true, seq(
    [0, { armL: -90, armR: -90, elbowL: 0, elbowR: 0, armTwistL: -60, armTwistR: -60, armOutL: 0, armOutR: 0 }],
    [0.125, { armTwistL: 60, armTwistR: 60 }],
    [0.25, { armL: -40, armR: -40, armOutL: -20, armOutR: -20, elbowL: 130, elbowR: 130, armTwistL: -50, armTwistR: -50 }],
    [0.375, { armOutL: 110, armOutR: 110, armL: -40, armR: -40, elbowL: 130, elbowR: 130, armTwistL: 0, armTwistR: 0 }],
    [0.5, { armOutL: 50, armOutR: 50, armL: 15, armR: 15, elbowL: 115, elbowR: 115, armTwistL: -70, armTwistR: -70 }],
    [0.625, { hipsX: 0.05, hipsRoll: 6 }], [0.75, { hipsX: -0.05, hipsRoll: -6 }], [0.875, { hipsX: 0, hipsRoll: 0, hipsY: 0.04, footL: -15, footR: -15 }],
    [0.95, { hipsY: 0, footL: 0, footR: 0, armL: -90, armR: -90, elbowL: 0, elbowR: 0, armOutL: 0, armOutR: 0, armTwistL: -60, armTwistR: -60 }],
  ), { waves: bounce(8, 0.015, 5) });
c('dance-twist', 'The twist', 'Twists the hips and knees one way and the chest the other, sinking low and coming up.', ['dance', 'twist', 'retro', '60s'],
  1, true, K([0, { ...squat(30), armL: -30, armR: -30, armOutL: 25, armOutR: 25, elbowL: 90, elbowR: 90, footL: -10, footR: -10 }]),
  { waves: [wv('hipsTurn', 30, 2), wv('torsoTurn', -45, 2), wv('armL', 15, 2), wv('armR', -15, 2), wv('hipsY', -0.04, 0.5, 0, true)] });
c('dance-chicken', 'Chicken dance', 'Flaps the elbows like wings, pecks the head and wiggles down.', ['dance', 'chicken', 'funny', 'party', 'kids'],
  2, true, seq(
    [0, { armL: -20, armR: -20, armOutL: 30, armOutR: 30, elbowL: 135, elbowR: 135, armTwistL: -40, armTwistR: -40, headPitch: 0, ...squat(20) }],
    [0.12, { armOutL: 70, armOutR: 70 }], [0.25, { armOutL: 30, armOutR: 30 }], [0.37, { armOutL: 70, armOutR: 70 }],
    [0.5, { armOutL: 30, armOutR: 30, headPitch: 20, torsoPitch: 15 }],
    [0.62, { headPitch: -5 }], [0.75, { headPitch: 20, ...squat(50), torsoPitch: 20 }], [0.87, { headPitch: 0, ...squat(20) }],
  ), { waves: [wv('hipsX', 0.03, 4)] });
c('dance-sprinkler', 'Sprinkler', 'One hand behind the head, the other arm ticks across like a lawn sprinkler, then swooshes back.', ['dance', 'funny', 'retro', 'party'],
  2, true, seq(
    [0, { armOutL: 120, armL: -35, elbowL: 130, armR: -90, armOutR: 70, elbowR: 0, hipsTurn: -40, kneeL: 20, kneeR: 15, hipsY: -0.03, headTurn: -20 }],
    [0.15, { hipsTurn: -20, armOutR: 55, headTurn: -10 }, 'step'],
    [0.3, { hipsTurn: 0, armOutR: 40, headTurn: 0 }, 'step'],
    [0.45, { hipsTurn: 20, armOutR: 25, headTurn: 10 }, 'step'],
    [0.6, { hipsTurn: 40, armOutR: 10, headTurn: 20 }, 'step'],
    [0.95, { hipsTurn: -40, armOutR: 70, headTurn: -20 }, 'inOut'],
  ));
c('dance-running-man', 'Running man', 'Runs on the spot: one knee lifts as the other foot slides back, arms punching down.', ['dance', 'hip hop', '90s', 'running man'],
  1, true, cycle([
    { legL: -70, kneeL: 90, legR: 0, kneeR: 10, footR: 10, armL: -30, armR: -30, elbowL: 100, elbowR: 100, armOutL: 15, armOutR: 15, hipsY: -0.02 },
    { legL: 0, kneeL: 15, legR: 30, kneeR: 20, footR: -20, armL: -60, armR: -60, elbowL: 60, elbowR: 60, armOutL: 15, armOutR: 15, hipsY: -0.06 },
    { legR: -70, kneeR: 90, legL: 0, kneeL: 10, footL: 10, armL: -30, armR: -30, elbowL: 100, elbowR: 100, armOutL: 15, armOutR: 15, hipsY: -0.02 },
    { legR: 0, kneeR: 15, legL: 30, kneeL: 20, footL: -20, armL: -60, armR: -60, elbowL: 60, elbowR: 60, armOutL: 15, armOutR: 15, hipsY: -0.06 },
  ]));
c('dance-cabbage-patch', 'Cabbage patch', 'Fists stirring in big circles in front of the chest, bouncing on the knees.', ['dance', 'hip hop', 'retro', 'stir'],
  1, true, K([0, { armL: -60, armR: -60, armOutL: 15, armOutR: 15, elbowL: 90, elbowR: 90, ...squat(25), torsoPitch: 10 }]),
  { waves: [wv('armL', 20, 1), wv('armR', 20, 1), wv('armOutL', 15, 1, 0.25), wv('armOutR', -15, 1, 0.25), wv('torsoRoll', 5, 1, 0.25), ...bounce(2, 0.02, 6)] });
c('dance-shuffle', 'Shuffle', 'Fast heel-toe shuffle with the feet kicking in and out, arms pumping.', ['dance', 'shuffle', 'edm', 'fast'],
  0.8, true, cycle([
    { legOutL: 20, kneeL: 15, footL: 15, legR: -30, kneeR: 60, legOutR: -5, armL: -20, armR: -40, elbowL: 90, elbowR: 90, hipsY: -0.04 },
    { legOutL: -5, kneeL: 25, footL: -15, legR: 0, kneeR: 15, legOutR: 15, armL: -40, armR: -20, elbowL: 90, elbowR: 90, hipsY: -0.02 },
    { legOutR: 20, kneeR: 15, footR: 15, legL: -30, kneeL: 60, legOutL: -5, armL: -40, armR: -20, elbowL: 90, elbowR: 90, hipsY: -0.04 },
    { legOutR: -5, kneeR: 25, footR: -15, legL: 0, kneeL: 15, legOutL: 15, armL: -20, armR: -40, elbowL: 90, elbowR: 90, hipsY: -0.02 },
  ], 'linear'));
c('dance-charleston', 'Charleston', 'Swivels on the balls of the feet, kicking forward and back with swinging arms: roaring twenties.', ['dance', 'charleston', '1920s', 'swing'],
  1.2, true, cycle([
    { legL: -35, kneeL: 20, footL: 10, legR: 0, kneeR: 15, armL: 30, armR: -40, armOutL: 30, armOutR: 30, elbowL: 20, elbowR: 20, hipsTurn: 10, torsoPitch: 10 },
    { legL: 0, kneeL: 20, legR: 0, kneeR: 20, legOutL: -6, legOutR: -6, armL: 0, armR: 0, armOutL: 40, armOutR: 40, hipsTurn: 0, hipsY: -0.04, torsoPitch: 5 },
    { legL: 30, kneeL: 60, footL: -20, legR: 0, kneeR: 15, armL: -40, armR: 30, armOutL: 30, armOutR: 30, elbowL: 20, elbowR: 20, hipsTurn: -10, torsoPitch: -5 },
    { legL: 0, kneeL: 20, legR: 0, kneeR: 20, legOutL: 6, legOutR: 6, armL: 0, armR: 0, armOutL: 40, armOutR: 40, hipsY: -0.04, torsoPitch: 5 },
  ]));
c('dance-salsa', 'Salsa basic', 'Quick-quick-slow steps forward and back with Cuban hip motion and a raised arm frame.', ['dance', 'salsa', 'latin', 'partner'],
  2, true, cycle([
    { legL: -18, kneeL: 10, legR: 6, kneeR: 15, hipsRoll: 6, hipsX: 0.03, armL: -50, armR: -60, armOutL: 40, armOutR: 40, elbowL: 80, elbowR: 70, torsoTurn: -6 },
    { legL: 0, kneeL: 20, legR: 0, kneeR: 8, hipsRoll: -6, hipsX: -0.03, armL: -50, armR: -60, armOutL: 40, armOutR: 40, elbowL: 80, elbowR: 70, torsoTurn: 0 },
    { legR: 18, kneeR: 25, footR: -15, legL: 0, kneeL: 8, hipsRoll: 6, hipsX: 0.03, armL: -50, armR: -60, armOutL: 40, armOutR: 40, elbowL: 80, elbowR: 70, torsoTurn: 6 },
    { legL: 0, kneeL: 8, legR: 0, kneeR: 20, hipsRoll: -6, hipsX: -0.03, armL: -50, armR: -60, armOutL: 40, armOutR: 40, elbowL: 80, elbowR: 70, torsoTurn: 0 },
  ]));
c('dance-hula', 'Hula', 'Knees soft, hips swaying in smooth figure-eights, arms flowing out to one side.', ['dance', 'hula', 'hawaii', 'smooth'],
  2.4, true, K([0, { ...squat(25), torsoPitch: 0, armOutL: 70, armOutR: 70, armL: -30, armR: -30, elbowL: 25, elbowR: 60, armTwistL: 30 }]),
  { waves: [wv('hipsX', 0.06, 2), wv('hipsRoll', 8, 2), wv('hipsTurn', 8, 2, 0.25), wv('armOutL', 15, 1), wv('armOutR', -15, 1), wv('elbowL', 15, 2), wv('elbowR', 15, 2, 0.5), wv('headRoll', 5, 1)] });
c('dance-pirouette', 'Pirouette', 'Rises onto the toes of one foot, the other tucked at the knee, and spins a full turn with arms rounded.', ['dance', 'ballet', 'spin', 'graceful'],
  1.6, true, seq(
    [0, { armL: -45, armR: -45, armOutL: 35, armOutR: 35, elbowL: 30, elbowR: 30, ...squat(25), legOutL: 20, legOutR: 20, torsoPitch: 0, hipsTurn: 0 }],
    [0.15, { hipsY: 0.04, legL: 0, kneeL: 0, footL: -40, legOutL: 0, legR: -40, kneeR: 90, legOutR: 45, footR: -30, armL: -75, armR: -75, armOutL: 20, armOutR: 20, elbowL: 50, elbowR: 50 }, 'out'],
    [0.75, { hipsTurn: 360 }, 'inOut'],
    [0.9, { ...squat(25), legOutL: 20, legOutR: 20, torsoPitch: 0, armL: -45, armR: -45, armOutL: 35, armOutR: 35, elbowL: 30, elbowR: 30, hipsTurn: 360 }],
    [0.985, {}],
    [1, { hipsTurn: 0 }, 'step'],
  ));
c('dance-port-de-bras', 'Ballet arms', 'A slow ballet plié: knees bend outward as the arms float up through first position to a crown overhead.', ['dance', 'ballet', 'graceful', 'slow'],
  4, true, cycle([
    { legOutL: 15, legOutR: 15, armL: -30, armR: -30, armOutL: 20, armOutR: 20, elbowL: 30, elbowR: 30, headPitch: -5 },
    { ...squat(55, 0.05), legOutL: 40, legOutR: 40, legL: -20, legR: -20, armL: -80, armR: -80, armOutL: 15, armOutR: 15, elbowL: 40, elbowR: 40, headPitch: 5 },
    { legOutL: 15, legOutR: 15, footL: -15, footR: -15, hipsY: 0.02, armL: -165, armR: -165, armOutL: 25, armOutR: 25, elbowL: 35, elbowR: 35, headPitch: -15 },
    { legOutL: 15, legOutR: 15, armOutL: 95, armOutR: 95, armL: -15, armR: -15, elbowL: 15, elbowR: 15, headTurn: 25 },
  ]));
c('dance-toprock', 'Toprock', 'Breakdance standing footwork: steps across and back with arms open and closed, upper body bouncing.', ['dance', 'breakdance', 'hip hop', 'b-boy'],
  1.2, true, cycle([
    { legL: -15, legOutL: -10, kneeL: 30, kneeR: 20, hipsTurn: 25, torsoPitch: 12, armL: -60, armR: -10, armOutL: 10, armOutR: 50, elbowL: 100, elbowR: 30, hipsY: -0.05 },
    { kneeL: 15, kneeR: 15, legOutL: 15, legOutR: 15, hipsTurn: 0, torsoPitch: 5, armL: -20, armR: -20, armOutL: 50, armOutR: 50, elbowL: 40, elbowR: 40, hipsY: -0.02 },
    { legR: -15, legOutR: -10, kneeR: 30, kneeL: 20, hipsTurn: -25, torsoPitch: 12, armR: -60, armL: -10, armOutR: 10, armOutL: 50, elbowR: 100, elbowL: 30, hipsY: -0.05 },
    { kneeL: 15, kneeR: 15, legOutL: 15, legOutR: 15, hipsTurn: 0, torsoPitch: 5, armL: -20, armR: -20, armOutL: 50, armOutR: 50, elbowL: 40, elbowR: 40, hipsY: -0.02 },
  ]));
c('dance-freeze', 'Breakdance freeze', 'Drops to one hand and freezes sideways with the legs bent in the air, holding the pose.', ['dance', 'breakdance', 'freeze', 'pose'],
  2.4, false, seq(
    [0, 'rest'],
    [0.2, { ...squat(110), torsoPitch: 40, armR: -40, elbowR: 10, armOutR: 30 }],
    [0.35, { hipsRoll: -65, hipsY: -0.5, hipsX: -0.2, torsoRoll: -20, armOutR: 60, armR: -10, elbowR: 15, armL: -100, armOutL: 40, elbowL: 110, legL: -70, kneeL: 110, legR: -40, kneeR: 120, legOutL: 30, headRoll: 15 }, 'out'],
    [0.75, { legL: -75 }],
    [0.9, { ...squat(80), hipsRoll: 0, hipsX: 0, torsoRoll: 0, armR: 0, armL: 0, armOutL: 10, armOutR: 10, elbowL: 20, elbowR: 20, legOutL: 0, headRoll: 0 }],
    [1, 'rest'],
  ));
c('dance-jazz-hands', 'Jazz hands', 'Hands shimmering out by the face, a sideways step and a big showbiz smile pose.', ['dance', 'jazz', 'showbiz', 'musical'],
  2, true, cycle([
    { armOutL: 95, armOutR: 95, armL: -40, armR: -40, armTwistL: 78, armTwistR: 78, elbowL: 60, elbowR: 60, hipsX: 0.04, legOutR: 12, kneeL: 15, torsoRoll: -6, headRoll: -8 },
    { armOutL: 95, armOutR: 95, armL: -40, armR: -40, armTwistL: 78, armTwistR: 78, elbowL: 60, elbowR: 60, hipsX: -0.04, legOutL: 12, kneeR: 15, torsoRoll: 6, headRoll: 8 },
  ]), { waves: [wv('armTwistL', 8, 12), wv('armTwistR', 8, 12, 0.5)] });
c('dance-vogue', 'Vogue', 'Frames the face with sharp angular arm shapes, hitting a new pose on every beat.', ['dance', 'vogue', 'fashion', 'pose'],
  2, true, seq(
    [0, { armR: -150, armOutR: 40, elbowR: 100, armTwistR: 60, armL: -60, armOutL: 10, elbowL: 120, armTwistL: -60, headTurn: -20, hipsX: 0.03, kneeL: 15 }],
    [0.25, { armR: -60, armOutR: 10, elbowR: 120, armTwistR: -60, armL: -150, armOutL: 40, elbowL: 100, armTwistL: 60, headTurn: 20, hipsX: -0.03, kneeL: 0, kneeR: 15 }, 'out'],
    [0.5, { armR: -90, armOutR: 80, elbowR: 90, armTwistR: 85, armL: -90, armOutL: 80, elbowL: 90, armTwistL: 85, headTurn: 0, headPitch: -10, hipsX: 0, kneeR: 0 }, 'out'],
    [0.75, { armR: -100, armOutR: 10, elbowR: 140, armTwistR: -30, armL: 10, armOutL: 45, elbowL: 110, armTwistL: -70, headPitch: 5, headRoll: 15, hipsX: 0.04, kneeL: 15 }, 'out'],
    [0.99, { armR: -100, armOutR: 10, elbowR: 140, armTwistR: -30, armL: 10, armOutL: 45, elbowL: 110, armTwistL: -70, headPitch: 5, headRoll: 15, hipsX: 0.04, kneeL: 15 }],
  ));
c('dance-hip-hop', 'Hip-hop groove', 'Laid-back hip-hop bounce with rolling shoulders and swinging arms.', ['dance', 'hip hop', 'groove', 'cool'],
  2, true, K([0, { ...squat(20), armL: -20, armR: -20, armOutL: 20, armOutR: 20, elbowL: 60, elbowR: 60, torsoPitch: 12, headPitch: 5 }]),
  { waves: [...bounce(4, 0.04, 12), wv('torsoRoll', 8, 2), wv('torsoTurn', 12, 1), wv('armL', 20, 2), wv('armR', 20, 2, 0.5), wv('headPitch', 8, 4, 0.1), wv('hipsX', 0.02, 2, 0.25)] });
c('dance-arm-wave', 'Arm wave', 'A ripple travels from the left fingertips across the shoulders to the right fingertips and back.', ['dance', 'popping', 'wave', 'smooth'],
  2, true, K([0, { armOutL: 90, armOutR: 90 }]),
  { waves: [wv('armOutL', 15, 1), wv('elbowL', 18, 1, 0.1, true), wv('torsoRoll', 6, 1, 0.25), wv('headRoll', 6, 1, 0.3), wv('armOutR', -15, 1, 0.5), wv('elbowR', 18, 1, 0.6, true)] });
c('dance-pop-lock', 'Pop and lock', 'Sharp hits that freeze in place: chest pops, arm locks, a wrist roll and a point.', ['dance', 'popping', 'locking', 'funk'],
  2, true, seq(
    [0, { ...squat(25), armL: -30, armR: -30, armOutL: 30, armOutR: 30, elbowL: 90, elbowR: 90, torsoPitch: 0 }],
    [0.1, { torsoPitch: -10, hipsY: -0.06 }, 'step'], [0.25, { torsoPitch: 0, armR: -90, elbowR: 10, armOutR: 40, armTwistR: 0 }, 'back'],
    [0.5, { armL: -170, elbowL: 10, armOutL: 20, armR: -30, elbowR: 90, armOutR: 30, headTurn: 20 }, 'back'],
    [0.75, { armL: -30, elbowL: 90, armOutL: 30, headTurn: -15, hipsX: 0.05, torsoRoll: -8 }, 'back'],
    [0.95, { headTurn: 0, hipsX: 0, torsoRoll: 0, torsoPitch: 0, ...squat(25), armL: -30, armR: -30, armOutL: 30, armOutR: 30, elbowL: 90, elbowR: 90 }],
  ));
c('dance-jig', 'Irish jig', 'Arms held straight and still at the sides while the feet kick, hop and cross fast.', ['dance', 'irish', 'jig', 'step dance'],
  1, true, cycle([
    { legR: -45, kneeR: 20, footR: -35, legL: 0, footL: -30, hipsY: 0.04, legOutR: -8 },
    { legR: 20, kneeR: 90, footR: -30, legL: 0, footL: -30, hipsY: 0.02 },
    { legL: -45, kneeL: 20, footL: -35, legR: 0, footR: -30, hipsY: 0.04, legOutL: -8 },
    { legL: 20, kneeL: 90, footL: -30, legR: 0, footR: -30, hipsY: 0.02 },
  ]), { waves: [wv('headPitch', 2, 4)] });
c('dance-cossack', 'Cossack squat kicks', 'Squats low with folded arms and kicks the legs out one at a time.', ['dance', 'cossack', 'folk', 'squat'],
  1, true, cycle([
    { ...squat(130, 0.1), legR: -80, kneeR: 0, footR: 20, armL: -50, armR: -50, armOutL: 15, armOutR: 15, elbowL: 120, elbowR: 120, armTwistL: -55, armTwistR: -55 },
    { ...squat(135, 0.1), armL: -50, armR: -50, armOutL: 15, armOutR: 15, elbowL: 120, elbowR: 120, armTwistL: -55, armTwistR: -55, hipsY: squat(135).hipsY! + 0.05 },
    { ...squat(130, 0.1), legL: -80, kneeL: 0, footL: 20, armL: -50, armR: -50, armOutL: 15, armOutR: 15, elbowL: 120, elbowR: 120, armTwistL: -55, armTwistR: -55 },
    { ...squat(135, 0.1), armL: -50, armR: -50, armOutL: 15, armOutR: 15, elbowL: 120, elbowR: 120, armTwistL: -55, armTwistR: -55, hipsY: squat(135).hipsY! + 0.05 },
  ], 'out'));
c('dance-can-can', 'Can-can', 'High straight-leg kicks alternating, arms out at the waist like holding a skirt.', ['dance', 'can-can', 'kick', 'cabaret'],
  1.2, true, cycle([
    { legL: -40, kneeL: 90, legR: 0, kneeR: 5, footR: -10, armOutL: 50, armOutR: 50, armL: 10, armR: 10, elbowL: 60, elbowR: 60, torsoPitch: -4 },
    { legL: -110, kneeL: 0, footL: -30, legR: 0, kneeR: 10, armOutL: 55, armOutR: 55, armL: 10, armR: 10, elbowL: 60, elbowR: 60, torsoPitch: -10, hipsY: -0.02 },
    { legR: -40, kneeR: 90, legL: 0, kneeL: 5, footL: -10, armOutL: 50, armOutR: 50, armL: 10, armR: 10, elbowL: 60, elbowR: 60, torsoPitch: -4 },
    { legR: -110, kneeR: 0, footR: -30, legL: 0, kneeL: 10, armOutL: 55, armOutR: 55, armL: 10, armR: 10, elbowL: 60, elbowR: 60, torsoPitch: -10, hipsY: -0.02 },
  ]));
c('dance-tap', 'Tap dance', 'Quick toe and heel taps with loose arms swinging and a showbiz lean.', ['dance', 'tap', 'showbiz', 'musical'],
  1, true, K([0, { ...squat(18), armOutL: 35, armOutR: 35, armL: -20, armR: -20, elbowL: 40, elbowR: 40, torsoPitch: 6 }]),
  { waves: [wv('footL', 25, 4), wv('footR', 25, 4, 0.5), wv('legL', -12, 2, 0.25, true), wv('legR', -12, 2, 0.75, true), wv('kneeL', 15, 2, 0.25, true), wv('kneeR', 15, 2, 0.75, true), wv('armL', 15, 2), wv('armR', 15, 2, 0.5), wv('hipsX', 0.02, 2)] });
const frame: Pose = { armL: -70, armR: -60, armOutL: 70, armOutR: 50, elbowL: 80, elbowR: 60, armTwistL: 60, torsoPitch: -4, headTurn: 25, headPitch: -6 };
c('dance-waltz', 'Waltz box step', 'Holds a partner frame and traces the waltz box: forward, side, together, back, side, together.', ['dance', 'waltz', 'ballroom', 'partner'],
  3, true, seq(
    [0, { ...frame, legL: -20, kneeL: 10, hipsY: -0.02 }],
    [1 / 6, { legL: 0, legOutR: 15, kneeL: 0, hipsY: 0.02, footL: -15, footR: -15 }],
    [2 / 6, { legOutR: 0, legL: 0, hipsY: 0, footL: 0, footR: 0 }],
    [3 / 6, { legR: 20, kneeR: 15, hipsY: -0.02 }],
    [4 / 6, { legR: 0, kneeR: 0, legOutL: 15, hipsY: 0.02, footL: -15, footR: -15 }],
    [5 / 6, { legOutL: 0, hipsY: 0, footL: 0, footR: 0 }],
  ), { waves: [wv('hipsTurn', 10, 1)] });
c('dance-tango', 'Tango walk', 'Slow, slow, quick-quick: strong gliding steps with a sharp head snap in a tight frame.', ['dance', 'tango', 'ballroom', 'dramatic'],
  2.4, true, seq(
    [0, { ...frame, ...squat(20), headTurn: 30, legL: -25 }],
    [0.25, { legL: 0, legR: -25, headTurn: 30 }],
    [0.5, { legR: 0, legL: -15, legOutL: 10 }, 'out'],
    [0.62, { legL: 0, legOutL: 0, legOutR: 8 }, 'out'],
    [0.75, { legOutR: 0, headTurn: -35 }, 'back'],
    [0.9, { headTurn: 30, legL: -25 }],
  ));
c('dance-stomp-clap', 'Stomp and clap', 'Stomp, stomp, clap: a big stadium rhythm.', ['dance', 'stomp', 'clap', 'rhythm', 'crowd'],
  1.5, true, seq(
    [0, { legL: -40, kneeL: 60, armL: -20, armR: -20, armOutL: 30, armOutR: 30, elbowL: 60, elbowR: 60 }],
    [0.15, { legL: 0, kneeL: 5, hipsY: -0.03 }, 'in'],
    [0.33, { legR: -40, kneeR: 60, hipsY: 0 }],
    [0.48, { legR: 0, kneeR: 5, hipsY: -0.03 }, 'in'],
    [0.6, { armL: -60, armR: -60, armOutL: 30, armOutR: 30, elbowL: 70, elbowR: 70, hipsY: 0 }],
    [0.7, { armOutL: -5, armOutR: -5 }, 'in'],
    [0.85, { armL: -20, armR: -20, armOutL: 30, armOutR: 30, elbowL: 60, elbowR: 60 }],
  ));
c('dance-disco-roll', 'Disco roll', 'Rolls the forearms around each other in front of the chest, swinging them up and down.', ['dance', 'disco', 'roll', 'retro'],
  2, true, K([0, { armL: -60, armR: -60, armOutL: 5, armOutR: 5, elbowL: 100, elbowR: 100, ...squat(15) }]),
  { waves: [wv('elbowL', 20, 4), wv('elbowR', 20, 4, 0.5), wv('armL', 40, 1), wv('armR', 40, 1), wv('hipsX', 0.04, 1), wv('hipsRoll', 5, 1), wv('headRoll', -5, 1)] });
c('dance-egyptian', 'Egyptian walk dance', 'Arms in flat angled shapes, one up one down, head sliding side to side.', ['dance', 'egypt', 'retro', 'funny'],
  2, true, cycle([
    { armOutL: 90, armL: -10, elbowL: 90, armTwistL: 85, armOutR: 90, armR: 10, elbowR: 90, armTwistR: -85, hipsTurn: -20, headTurn: -60, legL: -20, kneeL: 15, legR: 15 },
    { armOutR: 90, armR: -10, elbowR: 90, armTwistR: 85, armOutL: 90, armL: 10, elbowL: 90, armTwistL: -85, hipsTurn: 20, headTurn: 60, legR: -20, kneeR: 15, legL: 15 },
  ], 'linear'), { waves: [wv('hipsX', 0.03, 2)] });
c('dance-swim', 'Swim dance', 'Stroking the air with swimming arms and a wiggle down and up.', ['dance', 'swim', 'retro', 'funny'],
  2, true, K([0, { ...squat(25), armOutL: 20, armOutR: 20, elbowL: 30, elbowR: 30, armL: -100, armR: -100 }]),
  { waves: [wv('armL', 60, 2), wv('armR', 60, 2, 0.5), wv('torsoTurn', 12, 2), wv('hipsX', 0.03, 2, 0.25), wv('hipsY', -0.05, 0.5, 0, true)] });
c('dance-lasso', 'Lasso dance', 'One hand spins an invisible lasso overhead while the other holds the reins, hopping in place.', ['dance', 'country', 'western', 'cowboy'],
  1, true, K([0, { armR: -165, armOutR: 25, elbowR: 30, armL: -50, armOutL: 10, elbowL: 90, ...squat(25) }]),
  { waves: [wv('armOutR', 18, 1), wv('armR', 10, 1, 0.25), wv('hipsY', 0.05, 1, 0, true), wv('kneeL', -10, 1, 0, true), wv('kneeR', -10, 1, 0, true), wv('headPitch', -4, 2)] });
c('dance-grapevine', 'Grapevine', 'Line-dance grapevine: steps sideways, crossing behind, then taps and claps.', ['dance', 'line dance', 'country', 'step'],
  2, true, seq(
    [0, { legOutL: 0, legOutR: 0, armOutL: 25, armOutR: 25, elbowL: 40, elbowR: 40 }],
    [0.2, { legOutL: 18, kneeL: 15, hipsX: 0.02 }],
    [0.4, { legOutL: 10, legR: 18, legOutR: -9, kneeR: 15, hipsX: 0.04 }],
    [0.6, { legOutL: 18, legR: 0, legOutR: 5, kneeR: 0, hipsX: 0.02 }],
    [0.8, { legOutL: 0, legOutR: 0, kneeL: 25, footL: -20, legL: -10, hipsX: 0, armL: -60, armR: -60, armOutL: -5, armOutR: -5, elbowL: 80, elbowR: 80 }],
    [0.9, { kneeL: 0, footL: 0, legL: 0, armL: 0, armR: 0, armOutL: 25, armOutR: 25, elbowL: 40, elbowR: 40 }],
  ), { waves: bounce(4, 0.015, 5) });
c('dance-zombie', 'Zombie dance', 'Claw hands held up to one side, shoulders jerking as it shuffles: spooky party move.', ['dance', 'zombie', 'halloween', 'spooky'],
  2, true, cycle([
    { armL: -80, armR: -90, armOutL: 40, armOutR: 5, elbowL: 70, elbowR: 60, torsoRoll: -10, headRoll: -15, hipsX: 0.04, legOutL: 12, kneeL: 20, kneeR: 10, torsoPitch: 8 },
    { armL: -90, armR: -80, armOutL: 5, armOutR: 40, elbowL: 60, elbowR: 70, torsoRoll: 10, headRoll: 15, hipsX: -0.04, legOutR: 12, kneeL: 10, kneeR: 20, torsoPitch: 8 },
  ], 'back'), { waves: [wv('torsoPitch', 4, 4)] });
c('dance-body-roll', 'Body roll', 'A smooth wave rolling down the body from the chest through the hips to the knees.', ['dance', 'body roll', 'smooth', 'r&b'],
  1.6, true, K([0, { ...squat(20), armOutL: 25, armOutR: 25, elbowL: 30, elbowR: 30, armL: -10, armR: -10 }]),
  { waves: [wv('torsoPitch', 12, 1), wv('hipsPitch', -8, 1, 0.15), wv('kneeL', 10, 1, 0.3), wv('kneeR', 10, 1, 0.3), wv('headPitch', -8, 1, 0.85), wv('hipsY', -0.02, 1, 0.3)] });
c('dance-aerobics', 'Aerobics kicks', 'Front kicks with punching arms, alternating sides: an eighties workout.', ['dance', 'aerobics', 'workout', '80s'],
  1, true, cycle([
    { legL: -70, kneeL: 10, footL: -10, armR: -90, elbowR: 0, armL: 0, elbowL: 80, armOutL: 20, hipsY: -0.02 },
    { kneeL: 15, kneeR: 15, armL: -30, armR: -30, elbowL: 90, elbowR: 90, armOutL: 20, armOutR: 20, hipsY: -0.05 },
    { legR: -70, kneeR: 10, footR: -10, armL: -90, elbowL: 0, armR: 0, elbowR: 80, armOutR: 20, hipsY: -0.02 },
    { kneeL: 15, kneeR: 15, armL: -30, armR: -30, elbowL: 90, elbowR: 90, armOutL: 20, armOutR: 20, hipsY: -0.05 },
  ]));
c('dance-rave-jump', 'Rave jump', 'Jumps on every beat with a fist pumping at the sky.', ['dance', 'rave', 'party', 'edm', 'jump'],
  1, true, cycle([
    { ...squat(35), armR: -60, elbowR: 120, armOutR: 15, armL: 0, armOutL: 15, elbowL: 40, headPitch: 10 },
    { hipsY: 0.18, footL: -30, footR: -30, armR: -170, elbowR: 10, armOutR: 15, armL: 0, armOutL: 15, elbowL: 40, headPitch: -10 },
  ]));
c('dance-slow', 'Slow dance', 'Sways gently side to side with arms around an invisible partner.', ['dance', 'slow', 'romantic', 'prom'],
  4, true, K([0, { armL: -80, armR: -75, armOutL: 25, armOutR: 25, elbowL: 80, elbowR: 70, armTwistL: -40, armTwistR: -40, headRoll: 8, torsoPitch: 4 }]),
  { waves: [wv('hipsX', 0.04, 2), wv('hipsRoll', 3, 2), wv('hipsTurn', 15, 1), wv('kneeL', 6, 2, 0.25, true), wv('kneeR', 6, 2, 0.75, true)] });
c('dance-shimmy', 'Shoulder shimmy', 'Rapid shoulder shakes, leaning down and back up with a grin.', ['dance', 'shimmy', 'fun', 'party'],
  2, true, seq(
    [0, { armOutL: 40, armOutR: 40, elbowL: 80, elbowR: 80, armL: -20, armR: -20, torsoPitch: 0, hipsY: 0 }],
    [0.5, { ...squat(50), torsoPitch: 25 }],
  ), { waves: [wv('torsoTurn', 10, 16), wv('armL', 8, 16), wv('armR', -8, 16)] });
c('dance-spin-finish', 'Spin and pose', 'A quick spin finishing in a sharp pose with one arm high: end of the routine.', ['dance', 'finish', 'spin', 'pose'],
  1.6, false, seq(
    [0, 'rest'],
    [0.1, { armL: -40, armR: -40, armOutL: -10, armOutR: -10, elbowL: 120, elbowR: 120, footL: -20, footR: -20, hipsY: 0.02 }],
    [0.5, { hipsTurn: 360 }, 'inOut'],
    [0.62, { hipsTurn: 360, armR: -160, armOutR: 40, elbowR: 10, armL: 10, armOutL: 50, elbowL: 10, legOutL: 20, kneeL: 10, footL: 0, footR: 0, hipsY: -0.01, headPitch: -10, headRoll: -8 }, 'back'],
    [0.85, { hipsTurn: 360 }],
    ...spinEnd(),
  ));
c('dance-bulb', 'Bulb screw', 'One hand screws in a light bulb up high while the other pats the dog, bouncing: a Bollywood classic.', ['dance', 'bollywood', 'party', 'fun'],
  1, true, K([0, { armR: -160, armOutR: 30, elbowR: 15, armL: 10, armOutL: 40, elbowL: 50, armTwistL: -40, ...squat(25) }]),
  { waves: [wv('armTwistR', 40, 2), wv('armTwistL', 30, 2, 0.5), ...bounce(2, 0.025, 8), wv('hipsX', 0.02, 1), wv('headRoll', 6, 1)] });
c('dance-preppy', 'Preppy arm swing', 'Arms swing together from side to side as the hips sway the other way, smiling and snapping.', ['dance', '90s', 'funny', 'swing'],
  1.2, true, cycle([
    { armL: -30, armR: -30, armOutL: 60, armOutR: -10, elbowL: 40, elbowR: 60, hipsX: -0.04, hipsRoll: -5, torsoRoll: 6, headRoll: 8, kneeR: 15 },
    { armL: -30, armR: -30, armOutL: -10, armOutR: 60, elbowL: 60, elbowR: 40, hipsX: 0.04, hipsRoll: 5, torsoRoll: -6, headRoll: -8, kneeL: 15 },
  ]));
