import type { TemplateManifest } from '../manifest';

/**
 * Quiz (v1.2 step 2, `crtmpl2`): questions with two to four answers and a timer; tap the right one. A
 * score sticker counts right answers (100 each, up to 50 more for speed); the run ends after the last
 * question, or when the lives run out (0 lives: a wrong answer costs nothing but the points). Text-driven:
 * its questions are the game's `content` (`content.ts`), written in the editor's question list.
 */
export const quiz: TemplateManifest = {
  id: 'quiz',
  name: 'Quiz',
  version: '1.0.0',
  category: 'quiz',
  description: 'Questions with two to four answers and a timer; tap the right one. A score sticker counts right answers and speed.',
  inputs: ['tap'],
  assetSlots: [
    { id: 'backdrop', kind: 'image', label: 'Backdrop', size: { w: 720, h: 1280 } },
    { id: 'host', kind: 'image', label: 'Quiz host', size: { w: 256, h: 256 }, optional: true },
    { id: 'right', kind: 'sound', label: 'Right answer sound' },
    { id: 'wrong', kind: 'sound', label: 'Wrong answer sound', optional: true },
    { id: 'tick', kind: 'sound', label: 'Last seconds tick', optional: true },
    { id: 'over', kind: 'sound', label: 'Game-over sting', optional: true },
  ],
  textSlots: [
    { id: 'title', label: 'Title on the start card', max: 24 },
    { id: 'perfect', label: 'Line for a perfect score', max: 24, default: 'Perfect score!' },
  ],
  params: [
    // v1.2 step 5 (credit0): feel words for the timer (the preview side's chips).
    { id: 'timer', label: 'Seconds per question', type: 'number', min: 5, max: 25, step: 1, default: 12, feel: [{ label: 'Hectic', value: 6 }, { label: 'Normal', value: 12 }, { label: 'Chill', value: 20 }] },
    { id: 'lives', label: 'Lives (0: no lives)', type: 'number', min: 0, max: 5, step: 1, default: 0 },
    { id: 'shuffle', label: 'Shuffle the answers', type: 'boolean', default: true },
    { id: 'shuffle-questions', label: 'Shuffle the questions', type: 'boolean', default: false },
    {
      id: 'layout',
      label: 'Answer layout',
      type: 'choice',
      choices: [
        { id: 'stack', label: 'Stacked' },
        { id: 'grid', label: 'Two by two' },
      ],
      default: 'stack',
    },
    {
      id: 'style',
      label: 'Card style',
      type: 'choice',
      choices: [
        { id: 'show', label: 'Game show' },
        { id: 'paper', label: 'Paper' },
        { id: 'neon', label: 'Neon' },
      ],
      default: 'show',
    },
  ],
  // One placeholder level: a quiz paces by its questions (`contentRunSeconds`). 60 s keeps the server's
  // level-based length check open to both lengths (docs/supabase.md).
  levelPatterns: [{ id: 'quiz', label: 'Quiz', seconds: 60 }],
  levels: { min: 1, max: 1 },
  content: { kind: 'quiz', label: 'Questions', questions: { min: 2, max: 10 }, answers: { min: 2, max: 4 }, questionMax: 100, answerMax: 32, timer: 'timer', reveal: 1.5 },
};
