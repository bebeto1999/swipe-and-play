import type { TemplateManifest } from '../manifest';

/** Tap on the beat. One finger; v1.2 step 3: in one to three lanes, and long notes to hold. */
export const tapTiming: TemplateManifest = {
  id: 'tap-timing',
  name: 'Tap Timing',
  // 1.1.0 (step 19): the optional `over` sound, the game-over sting the player plays.
  version: '1.1.0',
  category: 'timing',
  description: 'Targets pulse to a beat; tap when the ring closes. A miss costs a life.',
  // v1.2 step 3: `hold` for the hold notes (a game without them ignores a hold, as the tap-only layer did).
  inputs: ['tap', 'hold'],
  assetSlots: [
    { id: 'hero', kind: 'image', label: 'Hero', size: { w: 256, h: 256 } },
    { id: 'target', kind: 'image', label: 'Target', size: { w: 128, h: 128 } },
    { id: 'backdrop', kind: 'image', label: 'Backdrop', size: { w: 720, h: 1280 }, optional: true },
    { id: 'hit', kind: 'sound', label: 'Hit sound' },
    { id: 'miss', kind: 'sound', label: 'Miss sound', optional: true },
    { id: 'over', kind: 'sound', label: 'Game-over sting', optional: true },
  ],
  textSlots: [
    { id: 'title', label: 'Title on the start card', max: 24 },
    { id: 'cheer', label: 'Cheer on a perfect hit', max: 20, default: 'Nice!' },
  ],
  params: [
    // v1.2 step 5 (credit0): feel words for the numbers a creator feels (the preview side's chips).
    { id: 'bpm', label: 'Beats per minute', type: 'number', min: 60, max: 180, step: 5, default: 100, feel: [{ label: 'Chill', value: 80 }, { label: 'Normal', value: 100 }, { label: 'Hectic', value: 140 }] },
    { id: 'hit-window', label: 'Hit window (ms)', type: 'number', min: 60, max: 240, step: 10, default: 120, feel: [{ label: 'Strict', value: 80 }, { label: 'Normal', value: 120 }, { label: 'Kind', value: 180 }] },
    { id: 'lives', label: 'Lives', type: 'number', min: 1, max: 5, step: 1, default: 3 },
    { id: 'mirror', label: 'Mirror the targets', type: 'boolean', default: false },
    {
      id: 'beat',
      label: 'Beat style',
      type: 'choice',
      choices: [
        { id: 'pulse', label: 'Pulse' },
        { id: 'ring', label: 'Closing ring' },
        { id: 'bounce', label: 'Bounce' },
      ],
      default: 'pulse',
    },
    // v1.2 step 3 (crvarnt): the variants, appended; each default is the game as it played before them.
    {
      id: 'lanes',
      label: 'Lanes',
      type: 'choice',
      choices: [
        { id: 'one', label: '1 lane', hint: 'Tap anywhere on the beat.' },
        { id: 'two', label: '2 lanes', hint: 'Notes ride in two lanes: tap the lane the note is in.' },
        { id: 'three', label: '3 lanes', hint: 'Notes ride in three lanes: tap the lane the note is in.' },
      ],
      default: 'one',
    },
    { id: 'holds', label: 'Hold notes', type: 'boolean', default: false, hint: 'Long notes: press on the beat and keep holding to the end.' },
  ],
  levelPatterns: [
    { id: 'steady', label: 'Steady beat', seconds: 20 },
    { id: 'syncopated', label: 'Syncopated', seconds: 25 },
    { id: 'accelerating', label: 'Accelerating', seconds: 30 },
  ],
  levels: { min: 1, max: 6 },
  variants: ['lanes', 'holds'],
  // v1.2 step 4 (crlevel): notes painted on lanes (a spot every quarter second, from 1.5 s in) and the rule cards.
  paint: {
    kinds: [{ id: 'note' }, { id: 'long', needs: { param: 'holds', value: true } }],
    step: 0.25,
    lead: 1.5,
    tail: 0.25,
    perLevel: 64,
    max: 160,
    lanes: { param: 'lanes', counts: { one: 1, two: 2, three: 3 } },
  },
  rules: { triggers: ['time', 'score', 'level'], effects: ['speed', 'sky', 'sounds', 'boss'], max: 8 },
};
