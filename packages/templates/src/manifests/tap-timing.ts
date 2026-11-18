import type { TemplateManifest } from '../manifest';

/** Tap on the beat. One finger, one input. */
export const tapTiming: TemplateManifest = {
  id: 'tap-timing',
  name: 'Tap Timing',
  // 1.1.0 (step 19): the optional `over` sound, the game-over sting the player plays.
  version: '1.1.0',
  category: 'timing',
  description: 'Targets pulse to a beat; tap when the ring closes. A miss costs a life.',
  inputs: ['tap'],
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
    { id: 'bpm', label: 'Beats per minute', type: 'number', min: 60, max: 180, step: 5, default: 100 },
    { id: 'hit-window', label: 'Hit window (ms)', type: 'number', min: 60, max: 240, step: 10, default: 120 },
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
  ],
  levelPatterns: [
    { id: 'steady', label: 'Steady beat', seconds: 20 },
    { id: 'syncopated', label: 'Syncopated', seconds: 25 },
    { id: 'accelerating', label: 'Accelerating', seconds: 30 },
  ],
  levels: { min: 1, max: 6 },
};
