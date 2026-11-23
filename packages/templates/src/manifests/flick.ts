import type { TemplateManifest } from '../manifest';

/** Flick physics: drag sideways to aim and let go; tilt nudges the puck. */
export const flick: TemplateManifest = {
  id: 'flick',
  name: 'Flick',
  // 1.1.0 (step 19): the optional `launch`, `miss` and `over` (the game-over sting) sounds.
  version: '1.1.0',
  category: 'physics',
  description: 'Drag left or right to aim, release to flick the puck into the goal past walls. Tilt nudges it.',
  inputs: ['hdrag', 'tilt'],
  assetSlots: [
    { id: 'puck', kind: 'image', label: 'Puck', size: { w: 128, h: 128 } },
    { id: 'goal', kind: 'image', label: 'Goal', size: { w: 160, h: 160 } },
    { id: 'wall', kind: 'image', label: 'Wall', size: { w: 64, h: 256 }, optional: true },
    { id: 'bounce', kind: 'sound', label: 'Bounce sound', optional: true },
    { id: 'score', kind: 'sound', label: 'Score sound' },
    { id: 'launch', kind: 'sound', label: 'Flick sound', optional: true },
    { id: 'miss', kind: 'sound', label: 'Missed shot sound', optional: true },
    { id: 'over', kind: 'sound', label: 'Game-over sting', optional: true },
  ],
  textSlots: [
    { id: 'title', label: 'Title on the start card', max: 24 },
    { id: 'win', label: 'Line when the puck goes in', max: 20, default: 'Goal!' },
  ],
  params: [
    // v1.2 step 5 (credit0): feel words for the numbers a creator feels (the preview side's chips).
    { id: 'friction', label: 'Table friction', type: 'number', min: 0.01, max: 0.2, step: 0.01, default: 0.05, feel: [{ label: 'Slippery', value: 0.02 }, { label: 'Normal', value: 0.05 }, { label: 'Sticky', value: 0.12 }] },
    { id: 'power', label: 'Flick power', type: 'number', min: 1, max: 5, step: 0.5, default: 3, feel: [{ label: 'Gentle', value: 2 }, { label: 'Normal', value: 3 }, { label: 'Wild', value: 4.5 }] },
    { id: 'walls', label: 'Walls per level', type: 'number', min: 0, max: 6, step: 1, default: 2, feel: [{ label: 'Open', value: 0 }, { label: 'Normal', value: 2 }, { label: 'Packed', value: 5 }] },
    { id: 'tilt-assist', label: 'Tilt steers the puck', type: 'boolean', default: false },
    {
      id: 'table',
      label: 'Table surface',
      type: 'choice',
      choices: [
        { id: 'felt', label: 'Felt' },
        { id: 'ice', label: 'Ice' },
        { id: 'sand', label: 'Sand' },
      ],
      default: 'felt',
    },
    // v1.2 step 3 (crvarnt): the variants, appended; each default is the game as it played before them.
    { id: 'moving', label: 'Moving goals', type: 'boolean', default: false, hint: 'Goals slide from side to side: lead them.' },
    { id: 'wind', label: 'Wind', type: 'boolean', default: false, hint: 'Wind pushes the puck sideways: aim against it.' },
  ],
  levelPatterns: [
    { id: 'open', label: 'Open table', seconds: 15 },
    { id: 'corridor', label: 'Corridor', seconds: 20 },
    { id: 'maze', label: 'Maze', seconds: 30 },
  ],
  levels: { min: 1, max: 10 },
  variants: ['moving', 'wind'],
  // v1.2 step 4 (crlevel): rule cards only (a flick level is a table laid out at once, not a timeline to paint).
  rules: { triggers: ['time', 'score', 'level'], effects: ['sky', 'sounds', 'boss', 'wind'], max: 8 },
  // v1.2 step 5 (credit0): a tap on the table (no picture slot) changes its surface.
  parts: [{ id: 'table', label: 'Table', param: 'table' }],
};
