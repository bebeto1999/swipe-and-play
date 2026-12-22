/** Swipe & Play feed setup for the "word" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const WORD_FEED: Record<string, FeedSettings> = {
  // Three wheels in one run (level events between them, the words found add up); the third one solved
  // ends it. Letters can be tapped as well as swiped (a tap off the wheel sends). The preview spells by itself.
  wordwheel: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 12 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'wordsFound',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'quiz',
    palette: ['#283466', '#3B4A86', '#FF8A3D', '#7C6CFF', '#FFE1A8', '#FFFFFF'],
  },
  // One practice word: found, or six guesses used, ends the run (6 points for a first-guess win down to
  // 1 for the sixth). The preview types words that fit the colours so far by itself.
  fiveletters: {
    play: { scene: 'Play', set: { mode: 'practice' } },
    preview: { scene: 'Play', set: { mode: 'practice' }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'quiz',
    palette: ['#141C28', '#1A2433', '#3FAF6A', '#D9A93A', '#FFE07A', '#FFFFFF'],
  },
  // Three rivals in one run (level events between them, your points add up); a lost match, or beating
  // the third rival, ends it. The preview picks categories and answers (right three times in four) by itself.
  quizduel: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 4 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'youScore',
    length: 'medium',
    moods: ['brainy', 'quick-reflex'],
    category: 'quiz',
    palette: ['#1B1F3B', '#252B52', '#FF8A3D', '#5B8CFF', '#FFD166', '#FFFFFF'],
  },
  // One small sudoku (more clues than easy in a feed): solved, or three mistakes, ends the run; the score
  // is the numbers placed. The preview picks the easiest cell and fills it in by itself.
  numberplace: {
    play: { scene: 'Play', set: { difficulty: 'easy' } },
    preview: { scene: 'Play', set: { difficulty: 'easy' }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'placed',
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'quiz',
    palette: ['#EAF0F8', '#FBF8F1', '#3D5AFE', '#2B3A55', '#FF8A3D', '#1F2A44'],
  },
  // One 45-second Colour Clash: the clock ends the run. The preview answers Yes/No by itself (mostly right).
  brainbits: {
    play: { scene: 'Colour Clash', set: { inSession: false } },
    preview: { scene: 'Colour Clash', set: { inSession: false }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'short',
    moods: ['brainy', 'quick-reflex'],
    category: 'quiz',
    palette: ['#17123D', '#231B57', '#A77BFF', '#FF5C8A', '#FFD166', '#FFFFFF'],
  },
};
