/** Work and tools, everyday actions and playing music. */
import type { AnimClip, Pose } from './clip';
import { cycle, gait, K, kneelR, maker, seq, sitChair, squat, wv } from './library-kit';

export const WORK_CLIPS: AnimClip[] = [];
export const EVERYDAY_CLIPS: AnimClip[] = [];
export const MUSIC_CLIPS: AnimClip[] = [];
const w = maker('Work & tools', WORK_CLIPS);
const e = maker('Everyday', EVERYDAY_CLIPS);
const m = maker('Music', MUSIC_CLIPS);

// ------------------------------------------------------------------------------- Work & tools
w('hammer', 'Hammer', 'Holds a nail with the left hand and drives it in with steady right-arm hammer blows.', ['hammer', 'build', 'construction', 'tool', 'loop'],
  0.8, true, [
    { t: 0, pose: { ...squat(20), torsoPitch: 22, armL: -60, armOutL: 5, elbowL: 70, armR: -125, armOutR: 15, elbowR: 95, headPitch: 15 } },
    { t: 0.55, pose: { ...squat(25), torsoPitch: 26, armL: -60, armOutL: 5, elbowL: 70, armR: -55, armOutR: 12, elbowR: 45, headPitch: 18 }, ease: 'in' },
    { t: 1, pose: { ...squat(20), torsoPitch: 22, armL: -60, armOutL: 5, elbowL: 70, armR: -125, armOutR: 15, elbowR: 95, headPitch: 15 }, ease: 'inOut' },
  ]);
w('dig', 'Dig with shovel', 'Stamps the shovel in with the right foot, levers the earth up and tosses it over the shoulder.', ['dig', 'shovel', 'garden', 'tool', 'loop'],
  2.2, true, cycle([
    { armL: -45, armOutL: 5, elbowL: 30, armR: -20, armOutR: -10, elbowR: 70, legR: -35, kneeR: 55, footR: 10, torsoPitch: 15, headPitch: 15 },
    { ...squat(50), armL: -30, elbowL: 10, armR: -10, elbowR: 50, legR: -20, kneeR: 40, torsoPitch: 40, headPitch: 10 },
    { armL: -70, elbowL: 30, armR: -40, elbowR: 90, torsoPitch: 15, torsoTurn: 10, headPitch: 5 },
    { armL: -90, armOutL: 20, elbowL: 40, armR: -60, elbowR: 100, torsoTurn: -35, hipsTurn: -10, torsoPitch: 5, headTurn: -20 },
  ]));
const axeUp: Pose = { legOutL: 15, legOutR: 15, armL: -175, armR: -175, armOutL: 5, armOutR: 5, elbowL: 50, elbowR: 45, torsoPitch: -12, headPitch: -10 };
const axeDown: Pose = { ...squat(30), legOutL: 15, legOutR: 15, armL: -45, armR: -45, armOutL: -8, armOutR: -8, elbowL: 0, elbowR: 0, torsoPitch: 38, headPitch: 15 };
w('chop-wood', 'Chop wood', 'Swings an axe high overhead with both hands and splits a log on the block.', ['axe', 'chop', 'wood', 'tool', 'loop'],
  1.6, true, [
    { t: 0, pose: axeUp }, { t: 0.5, pose: axeUp }, { t: 0.62, pose: axeDown, ease: 'in' }, { t: 0.75, pose: axeDown }, { t: 1, pose: axeUp },
  ]);
w('sweep', 'Sweep floor', 'Holds a broom low with both hands and sweeps in short strokes from side to side.', ['broom', 'sweep', 'clean', 'chores', 'loop'],
  1.4, true, K([0, { armL: -40, armOutL: -12, elbowL: 95, armR: -25, armOutR: 5, elbowR: 25, torsoPitch: 18, headPitch: 15, kneeL: 10, kneeR: 10 }]),
  { waves: [wv('torsoTurn', 22, 1), wv('armR', 12, 1, 0.25), wv('hipsX', 0.015, 1), wv('armOutR', 10, 1)] });
w('water-plants', 'Water plants', 'Tips a watering can over the plants, moving it slowly along the row.', ['garden', 'water', 'plants', 'chores', 'loop'],
  3, true, K([0, { armR: -45, armOutR: 15, elbowR: 25, armTwistR: -20, armL: -10, armOutL: 50, elbowL: 110, armTwistL: -60, torsoPitch: 15, headPitch: 20, hipsX: 0.02 }]),
  { waves: [wv('armR', 8, 1), wv('torsoTurn', 15, 1), wv('armTwistR', 15, 1, 0.25)] });
w('fish-cast', 'Cast fishing rod', 'Lifts the rod back over the right shoulder and flicks it forward to cast the line.', ['fishing', 'rod', 'cast', 'lake'],
  1.6, false, seq(
    [0, { armR: -60, elbowR: 60, armL: -55, elbowL: 70, armOutL: -10 }],
    [0.35, { armR: -165, elbowR: 100, armOutR: 15, armL: -120, elbowL: 100, torsoPitch: -10, torsoTurn: -15, legL: -15, kneeL: 15 }],
    [0.5, { armR: -85, elbowR: 15, armL: -80, elbowL: 40, torsoPitch: 15, torsoTurn: 10 }, 'in'],
    [0.75, { armR: -70, elbowR: 30, torsoPitch: 8 }],
    [1, { armR: -65, elbowR: 45, armL: -55, elbowL: 65, torsoPitch: 4, torsoTurn: 0, legL: -10, kneeL: 10 }],
  ));
w('fish-reel', 'Reel in', 'Leans back holding the rod up with the left hand while the right winds the reel.', ['fishing', 'rod', 'reel', 'catch', 'loop'],
  0.8, true, K([0, { ...squat(25), armL: -70, armOutL: -5, elbowL: 55, armR: -45, armOutR: 15, elbowR: 95, torsoPitch: -10, headPitch: 5 }]),
  { waves: [wv('armR', 10, 1), wv('elbowR', 10, 1, 0.25), wv('armL', 4, 2), wv('torsoPitch', -2, 2)] });
w('cook-stir', 'Stir the pot', 'Holds the pot handle and stirs round and round, leaning in to sniff.', ['cook', 'kitchen', 'stir', 'food', 'loop'],
  1.2, true, K([0, { armL: -40, armOutL: 20, elbowL: 80, armR: -45, armOutR: 5, elbowR: 70, torsoPitch: 14, headPitch: 20 }]),
  { waves: [wv('armR', 8, 1), wv('armOutR', 8, 1, 0.25), wv('elbowR', 6, 1, 0.5), wv('torsoTurn', 3, 1)] });
{
  const g = gait({ dur: 1.15, stride: 16, legBias: -4, knee: 55, kneePush: 28, arm: 0, bob: 0.03, sway: 0.02, roll: 3, foot: 12, twist: 0,
    base: { hipsY: -0.03, armL: -42, armR: -42, armOutL: 14, armOutR: 14, elbowL: 85, elbowR: 85, armTwistL: -45, armTwistR: -45, torsoPitch: -6, headPitch: 6 } });
  w('carry-box', 'Carry box', 'Walks holding a box in front with both arms, leaning back a little under the weight.', ['carry', 'box', 'deliver', 'walk', 'locomotion'],
    1.15, true, g.keys, { waves: g.waves, speed: 0.95 });
}
{
  const g = gait({ dur: 1.1, stride: 18, legBias: 4, knee: 58, kneePush: 30, arm: 0, bob: 0.03, foot: 12, twist: 0,
    base: { hipsY: -0.04, armL: -65, armR: -65, armOutL: 12, armOutR: 12, elbowL: 30, elbowR: 30, torsoPitch: 22, headPitch: -12 } });
  w('push-cart', 'Push cart', 'Leans in and walks behind a cart or wheelbarrow, arms out on the handles.', ['cart', 'push', 'shopping', 'wheelbarrow', 'locomotion'],
    1.1, true, g.keys, { waves: g.waves, speed: 1.1 });
}
w('type', 'Type on keyboard', 'Sits at a desk tapping away on a keyboard, head nodding to the screen.', ['type', 'computer', 'office', 'desk', 'sit', 'loop'],
  1.2, true, K([0, { ...sitChair, torsoPitch: 6, armL: -40, armR: -40, armOutL: 8, armOutR: 8, elbowL: 95, elbowR: 95, headPitch: 8 }]),
  { waves: [wv('elbowL', 4, 6), wv('elbowR', 4, 6, 0.33), wv('armOutL', 2, 3), wv('armOutR', 2, 4), wv('headPitch', 2, 1)] });
w('paint-roller', 'Paint wall', 'Rolls paint up and down the wall with a long roller held in both hands.', ['paint', 'roller', 'decorate', 'wall', 'loop'],
  1.6, true, cycle([
    { armL: -160, armR: -150, armOutL: 5, armOutR: 5, elbowL: 50, elbowR: 60, footL: -10, footR: -10, hipsY: 0.01, headPitch: -15 },
    { ...squat(35), armL: -75, armR: -70, armOutL: 5, armOutR: 5, elbowL: 25, elbowR: 30, torsoPitch: 15, headPitch: 0 },
  ]));
w('saw', 'Saw wood', 'Bent over a plank, pushes and pulls a hand saw with the right arm.', ['saw', 'wood', 'carpenter', 'tool', 'loop'],
  0.8, true, cycle([
    { ...squat(25), legOutL: 12, legOutR: 12, torsoPitch: 30, armL: -55, armOutL: 15, elbowL: 25, armR: -35, armOutR: 8, elbowR: 95, headPitch: 15 },
    { ...squat(25), legOutL: 12, legOutR: 12, torsoPitch: 34, armL: -55, armOutL: 15, elbowL: 25, armR: -75, armOutR: 8, elbowR: 25, headPitch: 15 },
  ]));
w('drill', 'Power drill', 'Braces a buzzing drill against the wall with both hands, leaning in.', ['drill', 'tool', 'diy', 'construction', 'loop'],
  1, true, K([0, { armR: -85, armOutR: 8, elbowR: 35, armL: -80, armOutL: -10, elbowL: 60, torsoPitch: 12, legL: -15, kneeL: 15, legR: 10, headPitch: 0 }]),
  { waves: [wv('armR', 1.5, 20), wv('armL', 1.5, 20, 0.5), wv('torsoTurn', 1, 20), wv('torsoPitch', 2, 1)] });
w('mop', 'Mop floor', 'Swings a mop in wide figure-eights across the floor.', ['mop', 'clean', 'floor', 'chores', 'loop'],
  2, true, K([0, { armL: -45, armOutL: -10, elbowL: 80, armR: -25, armOutR: 5, elbowR: 35, torsoPitch: 20, headPitch: 15, kneeL: 12, kneeR: 12 }]),
  { waves: [wv('torsoTurn', 28, 1), wv('armR', 15, 2), wv('hipsX', 0.03, 1), wv('armOutR', 12, 1, 0.25)] });
const rakeOut: Pose = { armL: -95, armR: -80, armOutL: 0, armOutR: 8, elbowL: 15, elbowR: 25, torsoPitch: 30, legL: -20, kneeL: 20, headPitch: 5 };
w('rake', 'Rake leaves', 'Reaches the rake out and drags the leaves back toward the feet.', ['rake', 'garden', 'leaves', 'autumn', 'loop'],
  1.6, true, [
    { t: 0, pose: rakeOut },
    { t: 0.6, pose: { armL: -40, armR: -25, armOutL: 0, armOutR: 8, elbowL: 70, elbowR: 60, torsoPitch: 12, legL: -10, kneeL: 10, headPitch: 15 } },
    { t: 1, pose: rakeOut },
  ]);
const pickUp: Pose = { legOutL: 14, legOutR: 14, legL: -12, armL: -165, armR: -160, armOutL: -5, armOutR: 15, elbowL: 70, elbowR: 85, torsoTurn: -20, torsoPitch: -8, headPitch: 5 };
const pickDown: Pose = { ...squat(40), legOutL: 14, legOutR: 14, legL: -30, armL: -40, armR: -40, armOutL: -8, armOutR: -5, elbowL: 10, elbowR: 10, torsoTurn: 5, torsoPitch: 38, headPitch: 15 };
w('pickaxe', 'Mine with pickaxe', 'Heaves a pickaxe up over the right shoulder and swings it down hard into the rock.', ['mine', 'pickaxe', 'dig', 'rock', 'tool', 'loop'],
  1.3, true, [
    { t: 0, pose: pickUp }, { t: 0.4, pose: pickUp }, { t: 0.55, pose: pickDown, ease: 'in' },
    { t: 0.68, pose: { ...pickDown, ...squat(42), legL: -30, torsoPitch: 40 }, ease: 'out' }, { t: 1, pose: pickUp },
  ]);
w('wipe-table', 'Wipe table', 'Bends over a table rubbing a cloth in circles, the other hand flat on the top.', ['clean', 'wipe', 'cloth', 'chores', 'loop'],
  1.2, true, K([0, { torsoPitch: 32, armR: -55, armOutR: 15, elbowR: 25, armL: -60, armOutL: 20, elbowL: 30, kneeL: 8, kneeR: 8, headPitch: 15 }]),
  { waves: [wv('armR', 10, 2), wv('armOutR', 12, 2, 0.25), wv('torsoTurn', 4, 2)] });
w('plant-seeds', 'Plant seeds', 'Kneels, scoops a hole, drops in a seed, pats the soil down and stands up.', ['garden', 'plant', 'seed', 'kneel'],
  3.4, false, seq(
    [0, 'rest'],
    [0.15, { ...kneelR, torsoPitch: 40, armL: -60, armR: -60, elbowL: 20, elbowR: 20, headPitch: 20 }],
    [0.25, { armR: -40, elbowR: 40 }], [0.32, { armR: -65, elbowR: 15 }], [0.39, { armR: -40, elbowR: 40 }],
    [0.5, { armR: -60, elbowR: 30, armTwistR: 60 }],
    [0.6, { armL: -55, armR: -55, elbowL: 10, elbowR: 10, armTwistR: 0 }], [0.66, { armL: -65, armR: -65 }], [0.72, { armL: -55, armR: -55 }], [0.78, { armL: -65, armR: -65 }],
    [1, 'rest'],
  ));
w('write-board', 'Write on board', 'Writes on a board at head height, the hand moving along the line, a book in the other hand.', ['teacher', 'write', 'board', 'school', 'loop'],
  2.4, true, seq(
    [0, { armR: -110, armOutR: 15, elbowR: 70, armL: -40, elbowL: 90, armOutL: 10, armTwistL: -40, headPitch: -5, headTurn: 5 }],
    [0.8, { armOutR: 40, headTurn: -15 }, 'linear'],
  ), { waves: [wv('elbowR', 5, 8), wv('armR', 4, 8, 0.25)] });
w('lift-box', 'Lift heavy box', 'Squats down, grips a heavy box, strains and stands up holding it at the waist.', ['lift', 'heavy', 'box', 'strain'],
  2.2, false, seq(
    [0, 'rest'],
    [0.25, { ...squat(110), torsoPitch: 30, armL: -55, armR: -55, armOutL: 25, armOutR: 25, elbowL: 15, elbowR: 15, headPitch: -5 }],
    [0.5, { hipsY: squat(100).hipsY, torsoPitch: 32 }],
    [0.85, { hipsY: -0.02, legL: 0, legR: 0, kneeL: 5, kneeR: 5, footL: 0, footR: 0, torsoPitch: -6, armL: -42, armR: -42, armOutL: 14, armOutR: 14, elbowL: 85, elbowR: 85, armTwistL: -45, armTwistR: -45, headPitch: 6 }],
    [1, { hipsY: -0.02 }],
  ), { waves: [wv('armOutL', 1, 14), wv('armOutR', 1, 14, 0.5)] });
w('knead-dough', 'Knead dough', 'Leans over a table pushing the dough away with the heels of both hands.', ['cook', 'bake', 'dough', 'kitchen', 'loop'],
  1.0, true, cycle([
    { torsoPitch: 22, armL: -45, armR: -45, armOutL: 5, armOutR: 5, elbowL: 70, elbowR: 70, headPitch: 15 },
    { torsoPitch: 34, armL: -70, armR: -70, armOutL: 5, armOutR: 5, elbowL: 15, elbowR: 15, headPitch: 15, kneeL: 6, kneeR: 6 },
  ]));
w('paint-easel', 'Paint canvas', 'Holds a palette in the left hand and dabs brush strokes on an easel, stepping back to judge.', ['paint', 'art', 'artist', 'easel', 'loop'],
  3, true, seq(
    [0, { armL: -40, armOutL: 25, elbowL: 90, armTwistL: -30, armR: -95, armOutR: 15, elbowR: 50, torsoPitch: 6, headRoll: 0, hipsPitch: 0 }],
    [0.15, { elbowR: 30 }], [0.25, { elbowR: 55, armOutR: 22 }], [0.35, { elbowR: 30 }], [0.45, { elbowR: 50, armOutR: 10 }],
    [0.65, { armR: -40, elbowR: 70, torsoPitch: -4, headRoll: 12, hipsPitch: -3 }],
    [0.85, { headRoll: -8 }],
  ));

// -------------------------------------------------------------------------------- Everyday
e('eat', 'Eat', 'Holds a plate in the left hand and forks food to the mouth, chewing between bites.', ['eat', 'food', 'meal', 'loop'],
  2.4, true, seq(
    [0, { armL: -50, armOutL: 10, elbowL: 90, armTwistL: -30, armR: -50, armOutR: 10, elbowR: 85, armTwistR: 0, headPitch: 15 }],
    [0.25, { armR: -56, armOutR: -17, elbowR: 133, armTwistR: -36, headPitch: 5 }],
    [0.35, { armR: -50, armOutR: 10, elbowR: 85, armTwistR: 0, headPitch: 15 }],
  ), { waves: [wv('headPitch', 3, 6)] });
e('drink', 'Drink', 'Raises a cup, tips the head back to drink and lowers it with a satisfied sigh.', ['drink', 'cup', 'thirsty', 'water'],
  2.4, false, seq(
    [0, 'rest'],
    [0.25, { armR: -56, armOutR: -17, elbowR: 133, armTwistR: -36 }],
    [0.4, { armR: -95, elbowR: 120, headPitch: -25, torsoPitch: -5 }],
    [0.7, { armR: -60, elbowR: 110, headPitch: 0, torsoPitch: 0 }],
    [1, 'rest'],
  ));
e('phone-call', 'Phone call', 'Holds a phone to the ear, nodding and gesturing with the free hand while shifting about.', ['phone', 'call', 'talk', 'loop'],
  4, true, seq(
    [0, { armR: -145, armOutR: 35, elbowR: 150, armTwistR: -61, headRoll: -10, armL: -30, armOutL: 15, elbowL: 80, armTwistL: 40, hipsX: 0.02, headPitch: 0, headTurn: 0 }],
    [0.3, { armL: -50, elbowL: 60, headPitch: 10 }],
    [0.5, { armL: -20, elbowL: 90, hipsX: -0.02, headPitch: 0 }],
    [0.75, { armL: 10, armOutL: 45, elbowL: 110, armTwistL: -60, headTurn: 15 }],
  ), { waves: [wv('headPitch', 3, 4)] });
e('read-book', 'Read a book', 'Holds an open book at chest height, reading and turning a page.', ['read', 'book', 'study', 'loop'],
  4, true, seq(
    [0, { armL: -14, armR: -14, armOutL: 5, armOutR: 5, elbowL: 105, elbowR: 105, armTwistL: -22, armTwistR: -22, headPitch: 30, headTurn: 0 }],
    [0.7, { headTurn: 6 }],
    [0.78, { armR: -20, armOutR: -17, elbowR: 100 }],
    [0.86, { armR: -14, armOutR: 5, elbowR: 105, headTurn: -6 }],
  ));
e('brush-teeth', 'Brush teeth', 'Scrubs the teeth with the right hand, a cup in the left.', ['brush', 'teeth', 'bathroom', 'morning', 'loop'],
  1.2, true, K([0, { armR: -56, armOutR: -14, elbowR: 133, armTwistR: -36, armL: -14, armOutL: 8, elbowL: 100, headPitch: -4 }]),
  { waves: [wv('armOutR', 6, 6), wv('elbowR', 3, 6, 0.25), wv('headTurn', 3, 2)] });
e('open-door', 'Open door', 'Reaches for the handle, turns it and pulls the door open, stepping back.', ['door', 'open', 'enter', 'house'],
  1.6, false, seq(
    [0, 'rest'],
    [0.3, { armR: -70, armOutR: 8, elbowR: 30, legR: -15, kneeR: 10, torsoPitch: 4 }],
    [0.42, { armTwistR: 50 }],
    [0.7, { armR: -45, elbowR: 70, armOutR: 30, armTwistR: 30, legR: 15, kneeR: 15, torsoTurn: -15, torsoPitch: -2 }],
    [1, 'rest'],
  ));
e('pick-up', 'Pick up', 'Squats down, grabs something off the floor with both hands and stands holding it.', ['pick up', 'grab', 'item', 'collect'],
  1.3, false, seq(
    [0, 'rest'],
    [0.4, { ...squat(105), torsoPitch: 40, armL: -50, armR: -50, armOutL: 10, armOutR: 10, elbowL: 10, elbowR: 10, headPitch: 20 }],
    [0.55, { elbowL: 30, elbowR: 30 }],
    [1, { hipsY: 0, legL: 0, legR: 0, kneeL: 0, kneeR: 0, footL: 0, footR: 0, torsoPitch: 0, armL: -40, armR: -40, armOutL: 5, armOutR: 5, elbowL: 95, elbowR: 95, headPitch: 15 }],
  ));
e('put-down', 'Put down', 'Holding something at the chest, squats and sets it on the floor, then stands.', ['put down', 'drop', 'place', 'item'],
  1.3, false, seq(
    [0, { armL: -40, armR: -40, armOutL: 5, armOutR: 5, elbowL: 95, elbowR: 95, headPitch: 15 }],
    [0.45, { ...squat(105), torsoPitch: 40, armL: -50, armR: -50, armOutL: 10, armOutR: 10, elbowL: 10, elbowR: 10, headPitch: 20 }],
    [0.6, { armOutL: 20, armOutR: 20 }],
    [1, 'rest'],
  ));
e('look-at-watch', 'Look at watch', 'Lifts the left wrist and glances at the watch.', ['time', 'watch', 'late', 'wait'],
  1.6, false, seq([0, 'rest'], [0.3, { armL: -55, armOutL: 5, elbowL: 100, armTwistL: -50, headPitch: 28, headTurn: 10 }], [0.7, { headPitch: 26 }], [1, 'rest']));
e('wipe-brow', 'Wipe brow', 'Drags a forearm across the sweaty forehead: phew!', ['phew', 'tired', 'hot', 'relief'],
  1.6, false, seq([0, 'rest'], [0.25, { armR: -122, armOutR: 40, elbowR: 128, armTwistR: -71, headPitch: -8 }], [0.55, { armOutR: 70, headPitch: -12, torsoPitch: -4 }], [0.75, { armR: -20, armOutR: 30, elbowR: 30, headPitch: 6, torsoPitch: 3 }], [1, 'rest']));
e('comb-hair', 'Fix hair', 'Runs a hand back over the hair twice, checking itself out.', ['hair', 'vain', 'cool', 'mirror'],
  2, false, seq(
    [0, 'rest'],
    [0.2, { armR: -155, armOutR: 60, elbowR: 132, armTwistR: -64, headRoll: -6, headPitch: -5 }],
    [0.4, { armR: -168, armOutR: 85, elbowR: 140 }],
    [0.55, { armR: -155, armOutR: 60, elbowR: 132 }],
    [0.75, { armR: -168, armOutR: 85, elbowR: 140 }],
    [1, 'rest'],
  ));
e('selfie', 'Take a selfie', 'Holds a phone up at arm\'s length, poses with a peace sign and snaps.', ['selfie', 'photo', 'phone', 'pose'],
  2.4, false, seq(
    [0, 'rest'],
    [0.25, { armR: -125, armOutR: 30, elbowR: 15, armTwistR: -30, headPitch: -10, headTurn: -15 }],
    [0.4, { armL: -95, armOutL: 35, armTwistL: 75, elbowL: 100, headRoll: 12, hipsX: -0.02, kneeR: 10 }, 'out'],
    [0.75, { headRoll: 10 }],
    [1, 'rest'],
  ));
e('scroll-phone', 'Scroll phone', 'Stands looking down at a phone in both hands, thumb scrolling.', ['phone', 'scroll', 'bored', 'modern', 'loop'],
  3, true, K([0, { armL: -14, armR: -16, armOutL: 5, armOutR: 5, elbowL: 105, elbowR: 105, armTwistL: -22, armTwistR: -22, headPitch: 35, torsoPitch: 4, hipsX: 0.02, kneeR: 8 }]),
  { waves: [wv('elbowR', 2, 6), wv('headTurn', 3, 1), wv('torsoPitch', -1, 1)] });
e('knock-door', 'Knock on door', 'Raps on a door three times with the right fist and waits.', ['knock', 'door', 'visit'],
  1.6, false, seq(
    [0, 'rest'], [0.2, { armR: -75, armOutR: 15, elbowR: 100, armTwistR: -30, headPitch: 3 }],
    [0.3, { elbowR: 75 }, 'in'], [0.38, { elbowR: 100 }], [0.46, { elbowR: 75 }, 'in'], [0.54, { elbowR: 100 }], [0.62, { elbowR: 75 }, 'in'], [0.72, { elbowR: 100 }],
    [1, 'rest'],
  ));
e('wash-hands', 'Wash hands', 'Rubs the hands together under a tap, head down.', ['wash', 'hands', 'clean', 'bathroom', 'loop'],
  1.2, true, K([0, { armL: -42, armR: -42, armOutL: -15, armOutR: -15, elbowL: 60, elbowR: 60, torsoPitch: 15, headPitch: 25 }]),
  { waves: [wv('armL', 6, 4), wv('armR', 6, 4, 0.5), wv('armTwistL', 12, 2), wv('armTwistR', 12, 2, 0.5)] });
e('handshake', 'Handshake', 'Reaches out and shakes hands with a few firm pumps.', ['handshake', 'greet', 'deal', 'meet'],
  1.8, false, seq(
    [0, 'rest'], [0.25, { armR: -55, armOutR: 5, elbowR: 45, armTwistR: -10, torsoPitch: 6, legR: -10 }],
    [0.38, { armR: -48 }], [0.5, { armR: -60 }], [0.62, { armR: -48 }], [0.74, { armR: -56 }],
    [1, 'rest'],
  ));
e('give-item', 'Give item', 'Holds something out with both hands, palms up, and offers it with a small bow.', ['give', 'offer', 'gift', 'hand over'],
  1.6, false, seq([0, 'rest'], [0.35, { armL: -70, armR: -70, armOutL: 6, armOutR: 6, elbowL: 40, elbowR: 40, armTwistL: 60, armTwistR: 60, torsoPitch: 14, headPitch: 6 }], [0.7, {}], [1, 'rest']));
e('search-pockets', 'Search pockets', 'Pats down its pockets and chest looking for something, puzzled.', ['search', 'lost', 'keys', 'pockets'],
  2.4, false, seq(
    [0, 'rest'],
    [0.15, { armL: 10, armR: 10, armOutL: 22, armOutR: 22, elbowL: 40, elbowR: 40, armTwistL: -30, armTwistR: -30, headPitch: 25 }],
    [0.28, { armOutL: 15, armOutR: 15 }], [0.38, { armOutL: 22, armOutR: 22 }],
    [0.5, { armL: -40, armR: -40, armOutL: -5, armOutR: -5, elbowL: 120, elbowR: 120, headPitch: 20 }],
    [0.62, { armL: 15, armR: 15, armOutL: 25, armOutR: 25, elbowL: 50, elbowR: 50, armTwistL: -60, armTwistR: -60, headPitch: 10, hipsTurn: 20, headTurn: -30 }],
    [0.8, { hipsTurn: 0, headTurn: 0, headPitch: 0, headRoll: 10 }],
    [1, 'rest'],
  ));
e('hail', 'Hail a ride', 'Steps to the curb and waves an arm high to stop a taxi or bus.', ['taxi', 'bus', 'hail', 'stop'],
  1.8, false, seq(
    [0, 'rest'],
    [0.25, { armR: -165, armOutR: 30, elbowR: 10, legR: -15, kneeR: 10, torsoRoll: -6, headTurn: -20 }],
    [0.4, { armOutR: 45 }], [0.55, { armOutR: 20 }], [0.7, { armOutR: 40 }],
    [1, 'rest'],
  ));
e('tie-shoe', 'Tie shoelace', 'Drops to one knee, ties the shoelace on the front foot and stands back up.', ['shoe', 'tie', 'kneel'],
  3, false, seq(
    [0, 'rest'],
    [0.2, { ...kneelR, torsoPitch: 45, armL: -45, armR: -45, armOutL: 5, armOutR: 15, elbowL: 40, elbowR: 40, headPitch: 25 }],
    [0.3, { elbowL: 60, elbowR: 30 }], [0.4, { elbowL: 35, elbowR: 60, armTwistR: 40 }], [0.5, { elbowL: 60, elbowR: 30, armTwistR: 0 }], [0.62, { armOutL: 25, armOutR: 30, elbowL: 25, elbowR: 25 }],
    [0.8, { ...squat(40), torsoPitch: 15, armL: 0, armR: 0, elbowL: 10, elbowR: 10, armOutL: 8, armOutR: 8, headPitch: 0 }],
    [1, 'rest'],
  ));
e('dust-off', 'Dust off', 'Brushes the dust off the shirt and trousers with quick swipes of both hands.', ['dust', 'clean', 'brush', 'after fall'],
  1.8, false, seq(
    [0, 'rest'],
    [0.15, { armL: -40, armR: -10, elbowL: 120, elbowR: 80, armOutL: -10, armTwistL: -50, headPitch: 25, torsoPitch: 10 }],
    [0.28, { armL: -20, elbowL: 90 }], [0.38, { armR: -40, elbowR: 120, armOutR: -10, armTwistR: -50, armL: -10, elbowL: 70 }], [0.5, { armR: -20, elbowR: 90 }],
    [0.62, { torsoPitch: 30, armL: -20, armR: -20, elbowL: 20, elbowR: 20, armOutL: 15, armOutR: 15 }], [0.72, { armL: 0, armR: 0 }], [0.8, { armL: -20, armR: -20 }],
    [1, 'rest'],
  ));
e('press-button', 'Press button', 'Pokes a button in front with the right index finger.', ['button', 'press', 'elevator', 'interact'],
  1.0, false, seq([0, 'rest'], [0.35, { armR: -75, armOutR: 5, elbowR: 40, headPitch: 8 }], [0.5, { armR: -82, elbowR: 15 }, 'out'], [0.65, { armR: -75, elbowR: 40 }], [1, 'rest']));
e('open-gift', 'Open present', 'Holds a gift box, lifts off the lid and jumps with joy at what\'s inside.', ['gift', 'present', 'birthday', 'surprise', 'happy'],
  2.6, false, seq(
    [0, 'rest'],
    [0.15, { armL: -45, armR: -45, armOutL: 15, armOutR: 15, elbowL: 85, elbowR: 85, armTwistL: -40, armTwistR: -40, headPitch: 25 }],
    [0.35, { armR: -120, armOutR: 30, elbowR: 40, armTwistR: 0, headPitch: 15 }],
    [0.5, { armR: -45, elbowR: 85, armTwistR: -40, armOutR: 15, headPitch: 20 }],
    [0.62, { torsoPitch: -10, headPitch: -15, armL: -10, armR: -10, armOutL: 130, armOutR: 130, elbowL: 10, elbowR: 10, armTwistL: 0, armTwistR: 0, hipsY: 0.12, footL: -30, footR: -30 }, 'out'],
    [0.75, { ...squat(25), torsoPitch: 0, headPitch: -8 }, 'in'],
    [1, 'rest'],
  ));

// ----------------------------------------------------------------------------------- Music
const guitar: Pose = { armL: -50, armOutL: 38, elbowL: 65, armTwistL: -20, armR: -25, armOutR: 12, elbowR: 95, armTwistR: -40 };
m('guitar-strum', 'Strum guitar', 'Holds the guitar neck in the left hand and strums with the right, tapping a foot.', ['guitar', 'strum', 'band', 'music', 'loop'],
  1, true, K([0, { ...guitar, headPitch: 12, headRoll: 6 }]),
  { waves: [wv('armR', 10, 4), wv('elbowR', 8, 4, 0.25), wv('footR', 15, 2, 0, true), wv('headPitch', 4, 2), wv('hipsY', -0.01, 1, 0, true)] });
m('guitar-solo', 'Guitar solo', 'Leans back on bent knees with the guitar neck raised high, picking furiously.', ['guitar', 'solo', 'rock', 'music', 'loop'],
  1.2, true, K([0, { ...guitar, ...squat(30), armL: -100, armOutL: 40, elbowL: 50, torsoPitch: -20, headPitch: -20, legOutL: 12, legOutR: 12 }]),
  { waves: [wv('armR', 3, 12), wv('elbowR', 3, 12, 0.25), wv('armL', 6, 2), wv('torsoRoll', 6, 1), wv('headRoll', 8, 1)] });
m('guitar-windmill', 'Guitar windmill', 'Rock-star windmill strum: the right arm swings in huge arcs as it jumps.', ['guitar', 'rock', 'windmill', 'music', 'loop'],
  1.2, true, K([0, { ...guitar, armR: -90, armOutR: 40, elbowR: 0, legOutL: 15, legOutR: 15 }]),
  { waves: [wv('armR', 90, 1), wv('hipsY', 0.1, 1, 0, true), wv('kneeL', 15, 1, 0.25, true), wv('kneeR', 15, 1, 0.25, true), wv('torsoPitch', 8, 1)] });
m('drums', 'Play drums', 'Seated at a kit, hitting the drums with alternating sticks and pumping the kick pedal.', ['drums', 'band', 'beat', 'music', 'sit', 'loop'],
  1, true, K([0, { ...sitChair, hipsY: -0.5, legOutL: 15, legOutR: 15, torsoPitch: 6, armL: -35, armR: -35, armOutL: 25, armOutR: 25, elbowL: 85, elbowR: 85, headPitch: 8 }]),
  { waves: [wv('armL', 14, 4), wv('armR', 14, 4, 0.5), wv('elbowL', 10, 4, 0.1), wv('elbowR', 10, 4, 0.6), wv('footR', 18, 2, 0, true), wv('headPitch', 6, 4)] });
m('piano', 'Play piano', 'Seated at the keys, hands travelling up and down, swaying with the music.', ['piano', 'keys', 'music', 'sit', 'loop'],
  3, true, K([0, { ...sitChair, torsoPitch: 8, armL: -40, armR: -40, armOutL: 15, armOutR: 15, elbowL: 95, elbowR: 95, headPitch: 15 }]),
  { waves: [wv('armOutL', 10, 1), wv('armOutR', -10, 1, 0.3), wv('elbowL', 4, 6), wv('elbowR', 4, 6, 0.5), wv('torsoRoll', 5, 1), wv('headRoll', 6, 1, 0.1), wv('torsoPitch', 4, 2)] });
m('conduct', 'Conduct orchestra', 'Beats time with a baton in the right hand, the left hand shaping the music.', ['conduct', 'orchestra', 'baton', 'music', 'loop'],
  2, true, seq(
    [0, { armR: -110, armOutR: 25, elbowR: 40, armL: -70, armOutL: 30, elbowL: 50, headPitch: -5 }],
    [0.25, { armR: -60, armOutR: 15 }, 'in'],
    [0.5, { armR: -80, armOutR: -10, armL: -100, elbowL: 30 }],
    [0.75, { armR: -75, armOutR: 55, armL: -60, elbowL: 60 }],
  ), { waves: [wv('torsoPitch', 3, 4), wv('hipsY', -0.01, 2, 0, true)] });
m('sing', 'Sing into mic', 'Holds a microphone to the mouth and sings, the free arm reaching out to the crowd.', ['sing', 'microphone', 'singer', 'music', 'loop'],
  2, true, seq(
    [0, { armR: -60, armOutR: -12, elbowR: 125, armTwistR: -36, armL: -60, armOutL: 50, elbowL: 30, armTwistL: 50, headPitch: -6, hipsX: 0.03, torsoPitch: 0 }],
    [0.5, { armL: -100, armOutL: 40, elbowL: 15, headPitch: -12, hipsX: -0.03, torsoPitch: -4 }],
  ), { waves: [wv('headRoll', 5, 1), wv('kneeL', 8, 2, 0, true)] });
m('sing-ballad', 'Sing ballad', 'Eyes up, hand on the heart, the other arm opening slowly as it sings a ballad.', ['sing', 'ballad', 'emotional', 'music', 'loop'],
  4, true, seq(
    [0, { armR: 7, armOutR: -20, elbowR: 117, armTwistR: -55, armL: -60, armOutL: 25, elbowL: 50, armTwistL: 0, headPitch: -15, headRoll: 6, torsoPitch: 0 }],
    [0.5, { armL: -90, armOutL: 70, elbowL: 15, armTwistL: 50, headPitch: -20, headRoll: -4, torsoPitch: -5 }],
  ), { waves: [wv('hipsX', 0.015, 1)] });
m('dj', 'DJ mixing', 'One hand holds headphones to the ear, the other scratches the deck, head bobbing.', ['dj', 'mix', 'party', 'music', 'loop'],
  1, true, K([0, { armL: -133, armOutL: 60, elbowL: 150, armTwistL: -49, armR: -50, armOutR: 15, elbowR: 75, torsoPitch: 14, headRoll: 10, kneeL: 10, kneeR: 10 }]),
  { waves: [wv('armOutR', 10, 4), wv('headPitch', 10, 2), wv('hipsY', -0.02, 1, 0, true), wv('torsoPitch', 3, 2)] });
m('violin', 'Play violin', 'Violin tucked under the chin, the bow arm sweeping long strokes, swaying.', ['violin', 'classical', 'strings', 'music', 'loop'],
  2, true, K([0, { armL: -75, armOutL: 25, elbowL: 115, armTwistL: 60, headRoll: 18, headTurn: 20, headPitch: 6, armR: -55, armOutR: 40, elbowR: 70 }]),
  { waves: [wv('armOutR', 25, 2), wv('elbowR', 25, 2, 0.1), wv('torsoRoll', 4, 1), wv('hipsX', 0.01, 1)] });
m('trumpet', 'Play trumpet', 'Lifts a trumpet to the lips with both hands, bell up, rocking with each blast.', ['trumpet', 'brass', 'jazz', 'music', 'loop'],
  1.2, true, K([0, { armL: -62, armR: -66, armOutL: -17, armOutR: -15, elbowL: 120, elbowR: 112, armTwistL: -36, armTwistR: -36, headPitch: -12, torsoPitch: -6 }]),
  { waves: [wv('torsoPitch', 4, 2), wv('headPitch', 3, 2), wv('armL', 3, 2), wv('armR', 3, 2), wv('kneeL', 6, 2, 0, true), wv('kneeR', 6, 2, 0, true)] });
m('flute', 'Play flute', 'Holds a flute out to the right side, fingers working, head tilted.', ['flute', 'woodwind', 'classical', 'music', 'loop'],
  2, true, K([0, { armL: -70, armOutL: -15, elbowL: 130, armTwistL: -30, armR: -65, armOutR: 35, elbowR: 80, armTwistR: -20, headTurn: -20, headRoll: -10 }]),
  { waves: [wv('elbowL', 2, 8), wv('elbowR', 2, 8, 0.5), wv('torsoRoll', 4, 1), wv('hipsX', 0.012, 1)] });
m('maracas', 'Shake maracas', 'Shakes a maraca in each hand in quick rhythm, hips swaying.', ['maracas', 'latin', 'rhythm', 'music', 'loop'],
  1, true, K([0, { armL: -60, armR: -60, armOutL: 30, armOutR: 30, elbowL: 90, elbowR: 90, kneeL: 10, kneeR: 10 }]),
  { waves: [wv('elbowL', 12, 4), wv('elbowR', 12, 4, 0.5), wv('hipsX', 0.03, 1), wv('hipsRoll', 4, 1), wv('headRoll', 5, 1, 0.25)] });
m('marching-drum', 'Marching drum', 'Marches on the spot with high knees, drumming a snare at the waist.', ['drum', 'march', 'parade', 'band', 'music', 'loop'],
  1, true, K([0, { armL: -30, armR: -30, armOutL: 20, armOutR: 20, elbowL: 85, elbowR: 85, legL: -30, legR: -30, kneeL: 35, kneeR: 35, headPitch: -4 }]),
  { waves: [wv('legL', 30, 1, 0.75), wv('legR', 30, 1, 0.25), wv('kneeL', 35, 1, 0.25), wv('kneeR', 35, 1, 0.75), wv('elbowL', 12, 4), wv('elbowR', 12, 4, 0.5), wv('hipsY', 0.02, 1, 0, true)] });
