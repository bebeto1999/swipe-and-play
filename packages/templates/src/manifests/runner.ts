import type { TemplateManifest } from '../manifest';

/** Endless-ish runner: tap to jump, hold to jump higher. */
export const runner: TemplateManifest = {
  id: 'runner',
  name: 'Runner',
  // 1.1.0 (step 19): the optional `pickup` (a coin) and `over` (the game-over sting) sounds.
  version: '1.1.0',
  category: 'runner',
  description: 'Your character runs; tap to jump over obstacles, hold for a longer jump, grab coins.',
  inputs: ['tap', 'hold'],
  assetSlots: [
    { id: 'runner', kind: 'image', label: 'Runner', size: { w: 128, h: 128 } },
    { id: 'obstacle', kind: 'image', label: 'Obstacle', size: { w: 96, h: 96 } },
    { id: 'coin', kind: 'image', label: 'Coin', size: { w: 64, h: 64 }, optional: true },
    { id: 'ground', kind: 'image', label: 'Ground strip', size: { w: 720, h: 160 }, optional: true },
    { id: 'jump', kind: 'sound', label: 'Jump sound' },
    { id: 'crash', kind: 'sound', label: 'Crash sound' },
    { id: 'pickup', kind: 'sound', label: 'Coin sound', optional: true },
    { id: 'over', kind: 'sound', label: 'Game-over sting', optional: true },
  ],
  textSlots: [
    { id: 'title', label: 'Title on the start card', max: 24 },
    { id: 'gameover', label: 'Line on the crash screen', max: 24, default: 'Ouch!' },
  ],
  params: [
    { id: 'speed', label: 'Run speed', type: 'number', min: 3, max: 12, step: 0.5, default: 6 },
    { id: 'gravity', label: 'Gravity', type: 'number', min: 0.5, max: 2, step: 0.1, default: 1 },
    { id: 'coins', label: 'Coins on the track', type: 'boolean', default: true },
    {
      id: 'theme',
      label: 'Time of day',
      type: 'choice',
      choices: [
        { id: 'day', label: 'Day' },
        { id: 'dusk', label: 'Dusk' },
        { id: 'night', label: 'Night' },
      ],
      default: 'day',
    },
  ],
  levelPatterns: [
    { id: 'flat', label: 'Flat ground', seconds: 20 },
    { id: 'hills', label: 'Hills', seconds: 30 },
    { id: 'gaps', label: 'Gaps', seconds: 30 },
  ],
  levels: { min: 1, max: 8 },
};
