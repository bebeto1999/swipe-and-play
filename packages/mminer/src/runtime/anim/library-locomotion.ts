/**
 * Walk and run cycles. Calibrated against Eadweard Muybridge's side-view plates (see REFERENCES.md):
 * walking: thigh about 24 deg forward / 14 back at contact, trailing knee ~35 at push-off, swing knee
 * ~60, small arm swing with soft elbows, torso nearly upright. Running: thigh up to ~50 forward and
 * ~30 back, swing knee 100+, elbows ~85-90, torso leaning 8-15 deg, hips highest in the flight phase.
 */
import type { AnimClip, AnimWave, Channel, Pose } from './clip';
import { cycle, gait, maker, mirror, mirrorClip, runArms, squat, wv, type GaitOpts } from './library-kit';

export const WALK_CLIPS: AnimClip[] = [];
export const RUN_CLIPS: AnimClip[] = [];
const walk = maker('Walk', WALK_CLIPS);
const run = maker('Run', RUN_CLIPS);

interface Tweak { drop?: Channel[]; keyPatch?: (p: Pose, i: number) => void; speed?: number }

const WALK: GaitOpts = {
  dur: 1.1, stride: 19, legBias: -5, knee: 62, kneeContact: 4, kneeSupport: 14, kneePush: 30, arm: 16,
  bob: 0.035, sway: 0.015, roll: 2, twist: 5, hipTwist: 4, foot: 14, nod: 1.5,
  base: { hipsY: -0.035, elbowL: 16, elbowR: 16, armOutL: 5, armOutR: 5, armL: -3, armR: -3, torsoPitch: 3 },
};
const RUN: GaitOpts = {
  dur: 0.66, stride: 32, legBias: -10, knee: 105, kneeContact: 15, kneeSupport: 38, kneePush: 20, arm: 36,
  bob: 0.07, bobPhase: 0.9, twist: 8, hipTwist: 6, foot: 18, flight: 0.3, sway: 0.01,
  base: { ...runArms, hipsY: -0.07, armL: -10, armR: -10, torsoPitch: 10, headPitch: -4 },
};

function g(defaults: GaitOpts, o: Partial<GaitOpts>, t: Tweak = {}) {
  const r = gait({ ...defaults, ...o, base: { ...defaults.base, ...o.base } });
  if (t.keyPatch) r.keys.forEach((k, i) => t.keyPatch!(k.pose, i));
  const waves: AnimWave[] = t.drop ? r.waves.filter((w) => !t.drop!.includes(w.ch)) : r.waves;
  return { keys: r.keys, waves, speed: t.speed ?? r.speed, dur: o.dur ?? defaults.dur };
}

function W(id: string, name: string, about: string, tags: string[], o: Partial<GaitOpts>, t?: Tweak) {
  const r = g(WALK, o, t);
  return walk(id, name, about, ['walk', ...tags], r.dur, true, r.keys, { waves: r.waves, speed: r.speed, ...(id === 'walk-normal' ? {} : { variantOf: 'walk-normal' }) });
}
function R(id: string, name: string, about: string, tags: string[], o: Partial<GaitOpts>, t?: Tweak) {
  const r = g(RUN, o, t);
  return run(id, name, about, ['run', ...tags], r.dur, true, r.keys, { waves: r.waves, speed: r.speed, ...(id === 'run-normal' ? {} : { variantOf: 'run-normal' }) });
}

// ------------------------------------------------------------------------------------- Walks

W('walk-normal', 'Walk', 'A natural everyday walk: heel strike, soft knees, small opposite arm swing.', ['default', 'normal'], {});
W('walk-happy', 'Happy walk', 'Bouncy steps, head up, arms swinging freely.', ['happy', 'cheerful', 'bouncy'],
  { dur: 0.95, stride: 22, knee: 66, arm: 28, bob: 0.06, roll: 4, nod: 3, extraWaves: [wv('headRoll', 5, 1)], base: { torsoPitch: -3, headPitch: -6, elbowL: 25, elbowR: 25 } });
W('walk-sad', 'Sad walk', 'Slow, short steps with the head hanging and arms barely moving.', ['sad', 'slow', 'down'],
  { dur: 1.45, stride: 13, knee: 45, arm: 6, bob: 0.02, nod: 1, base: { torsoPitch: 14, headPitch: 26, elbowL: 5, elbowR: 5, armOutL: 1, armOutR: 1 } });
W('walk-sneak', 'Sneak', 'Crouched, long careful steps with hands up like paws.', ['sneak', 'stealth', 'crouch', 'cartoon'],
  { dur: 1.6, stride: 22, legBias: -12, knee: 78, bob: 0.02, arm: 8, extraWaves: [wv('headTurn', 15, 1)],
    base: { ...squat(55), hipsY: -0.27, torsoPitch: 25, headPitch: -14, armL: -40, armR: -40, elbowL: 100, elbowR: 100, armOutL: 15, armOutR: 15 } });
W('walk-tiptoe', 'Tiptoe', 'Quick little steps on the toes, hands held up, trying to be quiet.', ['tiptoe', 'quiet', 'sneak'],
  { dur: 0.9, stride: 12, knee: 45, arm: 6, bob: 0.02, foot: 6,
    base: { hipsY: 0.03, footL: -25, footR: -25, armL: -20, armR: -20, armOutL: 25, armOutR: 25, elbowL: 100, elbowR: 100, torsoPitch: 6 } });
W('walk-march', 'March', 'Proud parade march with high knees and big straight-armed swings.', ['march', 'parade', 'soldier'],
  { dur: 1.0, stride: 25, legBias: -18, knee: 95, kneeSupport: 6, arm: 40, bob: 0.03, foot: 8, twist: 2,
    base: { elbowL: 5, elbowR: 5, torsoPitch: -3, headPitch: -4, armL: -10, armR: -10 } });
W('walk-proud', 'Proud walk', 'Chest out, chin up, unhurried strides with a little shoulder sway.', ['proud', 'confident', 'hero'],
  { dur: 1.3, stride: 20, arm: 22, twist: 7, roll: 2, base: { torsoPitch: -6, headPitch: -8, elbowL: 10, elbowR: 10 } });
W('walk-limp', 'Limp', 'Favours a hurt right leg: quick stiff step on it, body dips and leans.', ['hurt', 'injured', 'limp'],
  { dur: 1.3, stride: 14, knee: 50, arm: 8, extraWaves: [wv('hipsY', 0.03, 1), wv('hipsRoll', 6, 1), wv('torsoRoll', 4, 1)],
    base: { torsoPitch: 8, armR: -8, elbowR: 30, armOutR: 12 } },
  { keyPatch: (p) => { p.kneeR = Math.min(p.kneeR ?? 0, 22); }, drop: ['armR'] });
W('walk-zombie', 'Zombie walk', 'Arms reaching forward, head lolling, one foot dragging behind.', ['zombie', 'undead', 'spooky', 'halloween'],
  { dur: 1.8, stride: 14, knee: 38, arm: 4, roll: 7, sway: 0.04, foot: 0, extraWaves: [wv('headRoll', 6, 1, 0.2)],
    base: { armL: -85, armR: -80, elbowL: 10, elbowR: 10, armOutL: 5, armOutR: 5, headRoll: 18, headPitch: 12, torsoPitch: 10 } },
  { keyPatch: (p) => { p.kneeR = (p.kneeR ?? 0) * 0.5; } });
W('walk-robot', 'Robot walk', 'Stiff straight-legged steps, elbows locked at right angles, no bounce.', ['robot', 'mechanical', 'stiff'],
  { dur: 1.2, stride: 18, knee: 22, kneeContact: 0, kneeSupport: 0, kneePush: 0, bob: 0, foot: 0, roll: 0, sway: 0, twist: 0, hipTwist: 0, nod: 0, arm: 20,
    base: { hipsY: -0.03, elbowL: 90, elbowR: 90, armOutL: 3, armOutR: 3, torsoPitch: 0 } });
W('walk-catwalk', 'Catwalk', 'Runway strut: feet crossing a line, swinging hips, chin up.', ['model', 'fashion', 'strut'],
  { dur: 1.0, stride: 19, knee: 55, arm: 12, roll: 6, sway: 0.035, hipTwist: 9, twist: 6, nod: 0,
    base: { legOutL: -6, legOutR: -6, headPitch: -5, torsoPitch: -2, elbowL: 15, elbowR: 15 } });
W('walk-backwards', 'Walk backwards', 'Steps carefully backwards, the foot reaching back before the weight goes on it.', ['backwards', 'retreat'],
  { dur: 1.2, stride: 16, legBias: 0, knee: 55, arm: 14, backward: true, base: { torsoPitch: 5 } });

const strafeA: Pose = { hipsY: -0.01, legOutL: 0, legOutR: 0, armOutL: 6, armOutR: 6, elbowL: 15, elbowR: 15 };
const strafe = walk('walk-strafe-left', 'Side step left', 'Steps sideways to its left: left foot out, right foot follows.', ['walk', 'strafe', 'sideways'],
  1.0, true, cycle([
    strafeA,
    { ...strafeA, hipsX: -0.02, legOutL: 16, kneeL: 22, footL: 6, armOutL: 14, hipsRoll: -3 },
    { ...strafeA, hipsY: -0.04, legOutL: 12, legOutR: 12, kneeL: 6, kneeR: 6, armOutL: 10, armOutR: 10 },
    { ...strafeA, hipsX: 0.02, legOutR: -2, kneeR: 22, footR: 6, armOutR: 12, hipsRoll: 3 },
  ]), { speed: 0.9, variantOf: 'walk-normal' });
WALK_CLIPS.push(mirrorClip(strafe, 'walk-strafe-right', 'Side step right', 'Steps sideways to its right: right foot out, left foot follows.'));

W('walk-old', 'Old shuffle', 'Hunched, hands behind the back, short shuffling steps.', ['old', 'elderly', 'slow'],
  { dur: 1.3, stride: 10, knee: 26, kneeContact: 10, arm: 0, bob: 0.01, foot: 4, twist: 2,
    base: { torsoPitch: 22, headPitch: -12, kneeL: 6, kneeR: 6, armL: 25, armR: 25, armOutL: 8, armOutR: 8, elbowL: 60, elbowR: 60, armTwistL: -40, armTwistR: -40 } });
W('walk-tired', 'Tired walk', 'Dragging feet, slumped shoulders and swaying with every step.', ['tired', 'exhausted', 'drag'],
  { dur: 1.5, stride: 14, knee: 35, kneeContact: 10, arm: 8, bob: 0.02, roll: 4, sway: 0.02, foot: 6,
    base: { torsoPitch: 16, headPitch: 18, armL: -5, armR: -5, elbowL: 6, elbowR: 6 } });
W('walk-angry', 'Angry stomp walk', 'Heavy stomping steps, fists clenched, leaning in.', ['angry', 'mad', 'stomp'],
  { dur: 0.95, stride: 22, knee: 62, arm: 26, bob: 0.06, twist: 8, base: { armOutL: 14, armOutR: 14, elbowL: 40, elbowR: 40, torsoPitch: 12, headPitch: 8 } });
W('walk-scared', 'Scared walk', 'Hunched, hands at the chest, glancing around while creeping forward.', ['scared', 'afraid', 'nervous'],
  { dur: 1.2, stride: 14, knee: 52, arm: 0, extraWaves: [wv('headTurn', 28, 1, 0.1)],
    base: { ...squat(25), torsoPitch: 14, armL: -20, armR: -20, elbowL: 120, elbowR: 120, armOutL: -10, armOutR: -10, armTwistL: -30, armTwistR: -30 } });
W('walk-cool', 'Cool swagger', 'Slow laid-back swagger, wide arm swing and a nodding head.', ['cool', 'swagger', 'confident'],
  { dur: 1.3, stride: 18, arm: 22, twist: 12, roll: 4, nod: 4, armPhase: 0.05, base: { armOutL: 12, armOutR: 12, elbowL: 25, elbowR: 25, torsoPitch: -4 } });
W('walk-dizzy', 'Dizzy walk', 'Weaving and wobbling, arms out to catch its balance.', ['dizzy', 'wobbly', 'funny'],
  { dur: 1.4, stride: 15, knee: 50, arm: 10, sway: 0.07, roll: 10, extraWaves: [wv('torsoRoll', -8, 1), wv('headRoll', 12, 1, 0.3), wv('hipsTurn', 12, 1, 0.15)],
    base: { armOutL: 30, armOutR: 30, elbowL: 20, elbowR: 20 } });
W('walk-hurry', 'Brisk walk', 'Fast purposeful walk with pumping bent arms; late for something.', ['fast', 'hurry', 'brisk'],
  { dur: 0.85, stride: 22, knee: 66, arm: 28, bob: 0.04, base: { elbowL: 45, elbowR: 45, torsoPitch: 8 } });
W('walk-stroll', 'Stroll', 'Leisurely stroll with hands behind the back, enjoying the view.', ['relaxed', 'slow', 'park'],
  { dur: 1.5, stride: 15, knee: 50, arm: 0, bob: 0.02, twist: 3, extraWaves: [wv('headTurn', 12, 1, 0.2)],
    base: { armL: 25, armR: 25, armOutL: 8, armOutR: 8, elbowL: 60, elbowR: 60, armTwistL: -40, armTwistR: -40, headPitch: -3 } });
W('walk-texting', 'Walk while texting', 'Looks down at a phone held in both hands while walking.', ['phone', 'distracted', 'modern'],
  { dur: 1.25, stride: 16, knee: 55, arm: 0, nod: 0, base: { armL: -14, armR: -14, armOutL: 5, armOutR: 5, elbowL: 105, elbowR: 105, armTwistL: -22, armTwistR: -22, headPitch: 35, torsoPitch: 6 } });
W('walk-pockets', 'Hands-in-pockets walk', 'Casual walk with hands tucked into the pockets.', ['casual', 'cool', 'chill'],
  { dur: 1.2, stride: 18, arm: 0, twist: 5, nod: 2, base: { armL: 17, armR: 17, armOutL: 16, armOutR: 16, elbowL: 60, elbowR: 60, armTwistL: -35, armTwistR: -35 } });
W('walk-penguin', 'Penguin waddle', 'Tiny stiff steps rocking side to side, arms out like flippers.', ['penguin', 'waddle', 'funny', 'cute'],
  { dur: 0.7, stride: 8, knee: 10, kneeContact: 2, kneeSupport: 2, kneePush: 4, arm: 0, roll: 9, sway: 0.03, hipTwist: 0, twist: 0, foot: 0, bob: 0.01,
    extraWaves: [wv('armOutL', 8, 2), wv('armOutR', 8, 2), wv('torsoRoll', -4, 1)], base: { armOutL: 25, armOutR: 25, legOutL: -2, legOutR: -2 } });
W('walk-monster', 'Monster stomp', 'Huge heavy steps with arms wide; the ground shakes.', ['monster', 'giant', 'heavy', 'stomp'],
  { dur: 1.6, stride: 24, knee: 72, arm: 14, bob: 0.08, roll: 6, sway: 0.04,
    base: { legOutL: 10, legOutR: 10, armOutL: 40, armOutR: 40, elbowL: 40, elbowR: 40, torsoPitch: 10 } });
W('walk-toddler', 'Toddler walk', 'Wobbly wide-legged baby steps with arms up for balance.', ['baby', 'toddler', 'cute', 'wobbly'],
  { dur: 0.8, stride: 14, knee: 32, arm: 0, roll: 6, sway: 0.03, bob: 0.03, foot: 4,
    extraWaves: [wv('armOutL', 6, 1), wv('armOutR', 6, 1, 0.5)], base: { legOutL: 12, legOutR: 12, armOutL: 60, armOutR: 60, elbowL: 40, elbowR: 40, torsoPitch: -4 } });
W('walk-goose-step', 'Goose step', 'Straight legs kicked high in front, stiff arms: a toy-soldier march.', ['march', 'toy soldier', 'stiff'],
  { dur: 1.1, stride: 38, legBias: -22, knee: 5, kneeContact: 0, kneeSupport: 0, kneePush: 5, arm: 30, bob: 0.02, foot: 10, twist: 0,
    base: { elbowL: 0, elbowR: 0, torsoPitch: -4, headPitch: -6 } });
W('walk-wade', 'Wade', 'High lifted knees and raised arms, pushing through deep water or snow.', ['water', 'snow', 'deep', 'heavy'],
  { dur: 1.8, stride: 20, legBias: -15, knee: 100, arm: 10, bob: 0.04, roll: 4,
    base: { armOutL: 45, armOutR: 45, armL: -30, armR: -30, elbowL: 60, elbowR: 60, torsoPitch: 8 } });
W('walk-uphill', 'Walk uphill', 'Leaning into a slope, knees lifting higher and arms working.', ['hill', 'climb', 'slope'],
  { dur: 1.2, stride: 18, legBias: -15, knee: 78, kneeSupport: 22, arm: 22, base: { torsoPitch: 18, headPitch: -10, elbowL: 30, elbowR: 30 } });
W('walk-downhill', 'Walk downhill', 'Leaning back and braking with bent knees on a steep slope.', ['hill', 'slope', 'careful'],
  { dur: 1.0, stride: 17, knee: 55, kneeContact: 12, kneeSupport: 24, arm: 10, base: { torsoPitch: -8, armOutL: 16, armOutR: 16, elbowL: 25, elbowR: 25 } });
W('walk-ice', 'Walk on ice', 'Tiny flat-footed steps, knees bent, arms out wobbling for balance.', ['ice', 'slippery', 'careful', 'winter'],
  { dur: 1.2, stride: 7, knee: 25, arm: 0, roll: 4, sway: 0.02, foot: 0, bob: 0.01,
    extraWaves: [wv('armOutL', 7, 3), wv('armOutR', 7, 3, 0.5), wv('torsoRoll', 3, 2)], base: { ...squat(18), armOutL: 45, armOutR: 45, elbowL: 20, elbowR: 20 } });
W('walk-curious', 'Curious walk', 'Strolls along turning the head to look at everything around.', ['curious', 'tourist', 'explore'],
  { dur: 1.3, stride: 17, arm: 14, extraWaves: [wv('headTurn', 40, 1, 0.1), wv('torsoTurn', 8, 1, 0.1)], base: { headPitch: -8 } });
W('walk-cane', 'Walk with cane', 'Slow hunched walk leaning on a cane in the right hand.', ['old', 'cane', 'elderly'],
  { dur: 1.5, stride: 13, knee: 45, arm: 10, base: { torsoPitch: 15, headPitch: -8, armR: -25, elbowR: 30, armOutR: 10, elbowL: 15 } });
W('walk-gorilla', 'Gorilla walk', 'Low wide stance with long arms swinging near the ground.', ['gorilla', 'ape', 'animal', 'funny'],
  { dur: 1.0, stride: 20, knee: 55, arm: 20, roll: 8, sway: 0.04, bob: 0.05,
    base: { ...squat(40), hipsY: -0.17, legOutL: 15, legOutR: 15, torsoPitch: 35, headPitch: -25, armL: -40, armR: -40, armOutL: 25, armOutR: 25, elbowL: 15, elbowR: 15 } });

// -------------------------------------------------------------------------------------- Runs

R('jog', 'Jog', 'An easy jog: relaxed bent arms, moderate knee lift.', ['jog', 'easy'],
  { dur: 0.75, stride: 26, knee: 88, arm: 26, bob: 0.05, flight: 0.15, base: { torsoPitch: 6 } });
R('run-normal', 'Run', 'A strong steady run with pumping arms and a forward lean.', ['default', 'normal'], {});
R('run-sprint', 'Sprint', 'All-out sprint: big strides, high knees, arms driving hard, leaning forward.', ['sprint', 'fast', 'race'],
  { dur: 0.52, stride: 44, legBias: -14, knee: 125, arm: 55, bob: 0.08, flight: 0.5, base: { torsoPitch: 16, elbowL: 90, elbowR: 90 } });
R('run-panic', 'Panic run', 'Flailing arms high over the head, leaning back and screaming away.', ['panic', 'scared', 'funny', 'flee'],
  { dur: 0.6, stride: 32, knee: 100, arm: 0, extraWaves: [wv('armL', 35, 2), wv('armR', 35, 2, 0.5), wv('headTurn', 10, 1)],
    base: { armL: -130, armR: -130, armOutL: 40, armOutR: 40, elbowL: 30, elbowR: 30, torsoPitch: -6, headPitch: -15 } });

const skipA: Pose = { legL: 10, kneeL: 15, footL: -10, legR: -65, kneeR: 95, armL: -95, elbowL: 30, armR: 35, elbowR: 30, armOutL: 10, armOutR: 10, hipsY: -0.03, torsoPitch: 2 };
const skipB: Pose = { legL: 16, kneeL: 25, footL: -30, legR: -58, kneeR: 80, armL: -110, elbowL: 30, armR: 40, elbowR: 30, armOutL: 12, armOutR: 12, hipsY: 0.12, torsoPitch: -2 };
run('run-skip', 'Happy skip', 'Step-hop skipping with a knee lifted and the opposite arm high; pure joy.', ['run', 'skip', 'happy', 'kid'],
  0.8, true, cycle([skipA, skipB, mirror(skipA), mirror(skipB)]), { waves: [wv('headRoll', 6, 1)], speed: 2.4, variantOf: 'run-normal' });

R('run-airplane', 'Airplane run', 'Runs with arms straight out like wings, banking side to side.', ['airplane', 'kid', 'playful'],
  { dur: 0.7, stride: 28, knee: 90, arm: 0, roll: 10, extraWaves: [wv('torsoRoll', 8, 1)], base: { armOutL: 90, armOutR: 90, elbowL: 0, elbowR: 0, armL: 0, armR: 0 } });
R('run-backwards', 'Backpedal', 'Quick backward running steps, leaning forward to stay balanced.', ['backwards', 'defend', 'retreat'],
  { dur: 0.6, stride: 22, legBias: 0, knee: 80, arm: 24, backward: true, flight: 0, base: { torsoPitch: 12 } });
R('run-ninja', 'Ninja run', 'Bent far forward with straight arms swept back behind.', ['ninja', 'anime', 'fast'],
  { dur: 0.55, stride: 36, knee: 110, arm: 0, base: { torsoPitch: 40, headPitch: -30, armL: 55, armR: 55, armOutL: 10, armOutR: 10, elbowL: 5, elbowR: 5 } });
R('run-cartoon', 'Cartoon dash', 'Legs spinning in a blur, arms pumping wildly; a cartoon getaway.', ['cartoon', 'fast', 'funny'],
  { dur: 0.36, stride: 40, knee: 130, arm: 60, bob: 0.04, base: { torsoPitch: 18, elbowL: 60, elbowR: 60 } }, { speed: 7 });
R('run-tired', 'Tired jog', 'A labored, heavy jog with drooping head and low arms.', ['tired', 'exhausted', 'slow'],
  { dur: 0.85, stride: 20, knee: 65, arm: 15, bob: 0.04, roll: 4, flight: 0.1, base: { torsoPitch: 14, headPitch: 15, elbowL: 60, elbowR: 60 } });
R('run-look-back', 'Run looking back', 'Runs while glancing back over the shoulder at a chaser.', ['chase', 'flee', 'look back'],
  { dur: 0.66, base: { headTurn: 55, torsoTurn: 18 } });
R('run-sneak', 'Sneaky scurry', 'Quick crouched steps on the toes, keeping low and quiet.', ['sneak', 'stealth', 'scurry'],
  { dur: 0.5, stride: 26, knee: 95, arm: 12, bob: 0.03, foot: 6, base: { ...squat(45), torsoPitch: 28, footL: -15, footR: -15, elbowL: 95, elbowR: 95 } });

const shufA: Pose = { ...squat(25), armOutL: 20, armOutR: 20, elbowL: 50, elbowR: 50, legOutL: 10, legOutR: 10 };
const shuffle = run('run-shuffle-left', 'Side shuffle left', 'Low athletic side shuffle to its left, feet never crossing.', ['run', 'strafe', 'sideways', 'sport', 'defend'],
  0.5, true, cycle([
    shufA,
    { ...shufA, legOutL: 22, legOutR: 4, hipsY: (shufA.hipsY ?? 0) + 0.05, footL: 8, armOutL: 26 },
    { ...shufA, legOutL: 16, legOutR: 16, hipsY: (shufA.hipsY ?? 0) - 0.02 },
    { ...shufA, legOutL: 6, legOutR: 2, hipsY: (shufA.hipsY ?? 0) + 0.03, kneeR: 40 },
  ], 'linear'), { speed: 2.2, variantOf: 'run-normal' });
RUN_CLIPS.push(mirrorClip(shuffle, 'run-shuffle-right', 'Side shuffle right', 'Low athletic side shuffle to its right, feet never crossing.'));

R('run-carry-ball', 'Run with ball', 'Ball tucked under the right arm, left arm pumping; a rugby or football carry.', ['ball', 'football', 'rugby', 'sport'],
  { dur: 0.66, arm: 40, base: { armR: -20, elbowR: 115, armTwistR: -40, armOutR: 5 } }, { drop: ['armR', 'elbowR'] });
const swordRun = R('run-sword', 'Run with sword', 'Charges with a sword held low behind in the right hand.', ['sword', 'charge', 'knight'],
  { dur: 0.62, arm: 40, base: { armR: 35, elbowR: 20, armOutR: 12, prop: 50 } }, { drop: ['armR'] });
swordRun.prop = 'sword';
R('run-cover-head', 'Run covering head', 'Hunched run with both hands over the head, dodging rain or falling stuff.', ['rain', 'duck', 'scared', 'funny'],
  { dur: 0.6, stride: 28, knee: 95, arm: 0, base: { armL: -155, armR: -155, armOutL: 60, armOutR: 60, armTwistL: -64, armTwistR: -64, elbowL: 132, elbowR: 132, torsoPitch: 20, headPitch: 15 } });
R('run-kid', 'Kid run', 'Floppy, wobbly little run with arms flapping out to the sides.', ['kid', 'playful', 'cute'],
  { dur: 0.55, stride: 25, knee: 80, arm: 18, roll: 6, extraWaves: [wv('armOutL', 15, 2), wv('armOutR', 15, 2, 0.5)], base: { armOutL: 30, armOutR: 30, elbowL: 30, elbowR: 30, torsoPitch: 4 } });
R('run-zombie', 'Zombie sprint', 'A fast lurching zombie run, arms reaching ahead, head lolling.', ['zombie', 'undead', 'chase', 'spooky'],
  { dur: 0.6, stride: 30, knee: 80, arm: 6, roll: 8, base: { armL: -85, armR: -80, elbowL: 15, elbowR: 15, armOutL: 5, armOutR: 5, torsoPitch: 20, headRoll: 15, headPitch: 5 } });
R('run-robot', 'Robot run', 'Stiff mechanical run with locked elbows and no bounce.', ['robot', 'mechanical'],
  { dur: 0.6, stride: 28, knee: 70, kneeSupport: 10, kneeContact: 5, kneePush: 5, bob: 0, foot: 0, twist: 0, hipTwist: 0, arm: 40,
    base: { elbowL: 90, elbowR: 90, hipsY: -0.04, torsoPitch: 4, headPitch: 0 } });
R('run-bound', 'Bounding leaps', 'Long springy leaps from foot to foot, like a gazelle.', ['leap', 'bound', 'graceful'],
  { dur: 0.9, stride: 42, knee: 90, arm: 45, bob: 0.18, flight: 1.0, base: { elbowL: 40, elbowR: 40, torsoPitch: 6 } });
R('run-marathon', 'Distance run', 'Economical long-distance stride: low arms, light feet, steady rhythm.', ['marathon', 'endurance', 'steady'],
  { dur: 0.72, stride: 24, knee: 80, arm: 18, bob: 0.04, base: { elbowL: 95, elbowR: 95, armL: -5, armR: -5, torsoPitch: 5 } });
run('run-high-knees', 'High knees', 'Jogs almost on the spot, pumping each knee up to hip height.', ['run', 'drill', 'exercise', 'warm-up'],
  0.5, true, [{ t: 0, pose: { ...runArms, legL: -45, legR: -45, kneeL: 45, kneeR: 45, torsoPitch: -2, hipsY: 0.0 } }, { t: 1, pose: { ...runArms, legL: -45, legR: -45, kneeL: 45, kneeR: 45, torsoPitch: -2, hipsY: 0.0 } }],
  { waves: [wv('legL', 45, 1, 0.75), wv('legR', 45, 1, 0.25), wv('kneeL', 45, 1, 0.25), wv('kneeR', 45, 1, 0.75), wv('armL', 35, 1, 0.25), wv('armR', 35, 1, 0.75), wv('hipsY', 0.04, 1, 0, true), wv('footL', -15, 1, 0.75), wv('footR', -15, 1, 0.25)], speed: 1.2, variantOf: 'run-normal' });
R('run-uphill', 'Run uphill', 'Driving up a slope: strong lean, high knees and hard arm drive.', ['hill', 'slope', 'effort'],
  { dur: 0.7, stride: 26, legBias: -18, knee: 110, kneeSupport: 45, arm: 40, base: { torsoPitch: 22, headPitch: -12 } });
R('run-victory-lap', 'Victory lap', 'Jogs with both arms raised high, waving to the crowd.', ['victory', 'win', 'celebrate'],
  { dur: 0.75, stride: 24, knee: 80, arm: 0, flight: 0.1, extraWaves: [wv('armOutL', 10, 2), wv('armOutR', 10, 2, 0.5)],
    base: { armOutL: 140, armOutR: 140, armL: -10, armR: -10, elbowL: 10, elbowR: 10, headPitch: -15, torsoPitch: 0 } });
