import type { TemplateManifest } from '../manifest';

/**
 * Choice Story (v1.2 step 2, `crtmpl2`): scenes with two or three choices that lead to other scenes and to
 * endings; tap a choice. A scene shows one of three places and an optional character from the library.
 * The score is 10 for every scene seen in the run and 50 for a good ending. With a timer, the story moves
 * on by itself when time runs out (a choice is made for the player). Text-driven: its scenes are the
 * game's `content` (`content.ts`), a graph checked so every scene is reached and every path can end.
 */
export const story: TemplateManifest = {
  id: 'story',
  name: 'Choice Story',
  version: '1.0.0',
  category: 'story',
  description: 'Scenes with two or three choices that lead to other scenes and to endings; tap a choice. Find the good endings.',
  inputs: ['tap'],
  assetSlots: [
    { id: 'outside', kind: 'image', label: 'Place: outside', size: { w: 720, h: 1280 } },
    { id: 'inside', kind: 'image', label: 'Place: inside', size: { w: 720, h: 1280 } },
    { id: 'night', kind: 'image', label: 'Place: at night', size: { w: 720, h: 1280 } },
    { id: 'hero', kind: 'image', label: 'Character: hero', size: { w: 256, h: 256 } },
    { id: 'friend', kind: 'image', label: 'Character: friend', size: { w: 256, h: 256 } },
    { id: 'choose', kind: 'sound', label: 'Choice sound' },
    { id: 'good', kind: 'sound', label: 'Good ending sound', optional: true },
    { id: 'over', kind: 'sound', label: 'Game-over sting', optional: true },
  ],
  textSlots: [
    { id: 'title', label: 'Title on the start card', max: 24 },
    { id: 'good-end', label: 'Banner on a good ending', max: 24, default: 'A good ending!' },
    { id: 'the-end', label: 'Banner on another ending', max: 24, default: 'The end' },
  ],
  params: [
    // v1.2 step 5 (credit0): feel words for the timer (the preview side's chips); 0 is no limit.
    { id: 'timer', label: 'Seconds to choose (0: no limit)', type: 'number', min: 0, max: 20, step: 5, default: 15, feel: [{ label: 'No rush', value: 0 }, { label: 'Hectic', value: 5 }, { label: 'Normal', value: 15 }, { label: 'Chill', value: 20 }] },
    {
      id: 'typing',
      label: 'Words appear',
      type: 'choice',
      choices: [
        { id: 'type', label: 'Letter by letter' },
        { id: 'instant', label: 'All at once' },
      ],
      default: 'type',
    },
    {
      id: 'frame',
      label: 'Text box',
      type: 'choice',
      choices: [
        { id: 'bubble', label: 'Speech bubble' },
        { id: 'book', label: 'Storybook' },
        { id: 'screen', label: 'Screen' },
      ],
      default: 'bubble',
    },
  ],
  // One placeholder level: a story paces by its scenes (`contentRunSeconds`); see quiz.ts.
  levelPatterns: [{ id: 'story', label: 'Story', seconds: 60 }],
  levels: { min: 1, max: 1 },
  content: {
    kind: 'story',
    label: 'Scenes',
    scenes: { min: 3, max: 12 },
    choices: { min: 2, max: 3 },
    endings: { min: 2, max: 6 },
    textMax: 140,
    choiceMax: 32,
    places: ['outside', 'inside', 'night'],
    characters: ['hero', 'friend'],
    timer: 'timer',
    read: 8,
    turn: 1,
  },
};
