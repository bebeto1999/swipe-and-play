import type { TemplateManifest } from '../manifest';

/** Endless-ish runner: tap to jump, hold to jump higher; v1.2 step 3: or duck, or jump twice, past rows or towers, with a power-up. */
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
    // v1.2 step 5 (credit0): feel words for the numbers a creator feels (the preview side's chips).
    { id: 'speed', label: 'Run speed', type: 'number', min: 3, max: 12, step: 0.5, default: 6, feel: [{ label: 'Chill', value: 4.5 }, { label: 'Normal', value: 6 }, { label: 'Hectic', value: 9 }] },
    { id: 'gravity', label: 'Gravity', type: 'number', min: 0.5, max: 2, step: 0.1, default: 1, feel: [{ label: 'Floaty', value: 0.7 }, { label: 'Normal', value: 1 }, { label: 'Heavy', value: 1.5 }] },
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
    // v1.2 step 3 (crvarnt): the variants, appended; each default is the runner as it played before them.
    {
      id: 'move',
      label: 'Moves',
      type: 'choice',
      choices: [
        { id: 'jump', label: 'Jump', hint: 'Tap to jump, hold to jump higher.' },
        { id: 'duck', label: 'Jump and duck', hint: 'Tap the top half to jump, the lower half to duck under bars.' },
        { id: 'double-jump', label: 'Double jump', hint: 'Tap again in the air for a second jump over wide gaps.' },
      ],
      default: 'jump',
    },
    {
      id: 'obstacles',
      label: 'Obstacles',
      type: 'choice',
      choices: [
        { id: 'crates', label: 'Crates', hint: 'Crates in ones and twos.' },
        { id: 'rows', label: 'Long rows', hint: 'Rows of three to five crates: hold the jump or jump twice.' },
        { id: 'towers', label: 'Towers', hint: 'Crates stacked two high: jump early or hold.' },
      ],
      default: 'crates',
    },
    {
      id: 'powerup',
      label: 'Power-up',
      type: 'choice',
      choices: [
        { id: 'none', label: 'None', hint: 'No power-up on the track.' },
        { id: 'shield', label: 'Shield', hint: 'A bubble on the track that takes one crash for you.' },
        { id: 'magnet', label: 'Magnet', hint: 'Pulls every coin in for a few seconds.' },
        { id: 'slow', label: 'Slow-mo', hint: 'Slows the run down for a few seconds.' },
      ],
      default: 'none',
    },
  ],
  levelPatterns: [
    { id: 'flat', label: 'Flat ground', seconds: 20 },
    { id: 'hills', label: 'Hills', seconds: 30 },
    { id: 'gaps', label: 'Gaps', seconds: 30 },
  ],
  levels: { min: 1, max: 8 },
  variants: ['move', 'obstacles', 'powerup'],
  // v1.2 step 4 (crlevel): the level painter (a spot every half second, from 2 s in) and the rule cards.
  paint: {
    kinds: [
      { id: 'crate' },
      { id: 'row' },
      { id: 'tower' },
      { id: 'bar', needs: { param: 'move', value: 'duck' } },
      { id: 'gap' },
      { id: 'wide-gap', needs: { param: 'move', value: 'double-jump' } },
      { id: 'coins' },
      { id: 'shield' },
      { id: 'magnet' },
      { id: 'slow' },
    ],
    step: 0.5,
    lead: 2,
    tail: 0.5,
    perLevel: 40,
    max: 160,
  },
  rules: { triggers: ['time', 'score', 'coins', 'level'], effects: ['speed', 'sky', 'sounds', 'boss', 'power'], max: 8 },
  // v1.2 step 5 (credit0): what a tap on the preview can change beside the pictures: the sky (its time of day) and a power-up.
  parts: [
    { id: 'sky', label: 'Sky', param: 'theme' },
    { id: 'power', label: 'Power-up', param: 'powerup' },
  ],
};
