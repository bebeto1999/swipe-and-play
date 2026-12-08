/**
 * Examples in the "word" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/word/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { wordWheelProject } from '../word/wordwheel';
import { fiveLettersProject } from '../word/fiveletters';
import { quizDuelProject } from '../word/quizduel';
import { numberPlaceProject } from '../word/numberplace';
import { brainBitsProject } from '../word/brainbits';

export const WORD_EXAMPLES: Example[] = [
  { id: 'wordwheel', section: 'word', name: 'Word Wheel', blurb: '2D word connect: swipe across a wheel of letters to fill a crossword, find bonus words for coins, shuffle and hint through 24 levels.', mode: '2d', color: '#7C6CFF', make: wordWheelProject, category: ['game'], genre: 'Word' },
  { id: 'fiveletters', section: 'word', name: 'Five Letters', blurb: '2D word guess: find the hidden five-letter word in six tries with green and gold clues; a daily word, endless practice, streaks and a guess chart.', mode: '2d', color: '#3FAF6A', make: fiveLettersProject, category: ['game'], genre: 'Word' },
  { id: 'quizduel', section: 'word', name: 'Quiz Duel', blurb: '2D trivia duel: pick categories, beat the ten-second clock and out-score eight bot rivals over 177 original questions in six categories.', mode: '2d', color: '#5B8CFF', make: quizDuelProject, category: ['game'], genre: 'Trivia' },
  { id: 'numberplace', section: 'word', name: 'Number Place', blurb: '2D sudoku: fresh puzzles with one solution at easy, medium and hard; notes, undo, hints, three mistakes and best times.', mode: '2d', color: '#3D5AFE', make: numberPlaceProject, category: ['game'], genre: 'Sudoku' },
  { id: 'brainbits', section: 'word', name: 'Brain Bits', blurb: '2D brain training: five quick games for focus, maths, memory, speed and recall; a daily workout of three, skill scores and a Brain score that grows.', mode: '2d', color: '#A77BFF', make: brainBitsProject, category: ['game', 'collection'], genre: 'Brain training' },
];
