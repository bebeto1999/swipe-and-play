/** Swipe & Play feed setup for the "board" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const BOARD_FEED: Record<string, FeedSettings> = {
  // One of the quickest winnable draw-1 deals on a four-minute clock: clearing it (score plus a time
  // bonus), getting stuck or the clock running out ends the run. The preview: the steady player plays deals.
  patience: {
    play: { scene: 'Play', set: { drawMode: 1 } },
    preview: { scene: 'Play', set: { drawMode: 1 }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['chill', 'brainy'],
    category: 'quiz',
    palette: ['#17714A', '#0F5A39', '#C4314B', '#FFFDF7', '#F6C453', '#FFFFFF'],
  },
  // A race on the first table at fast speed: the first player with a pawn home wins and ends the run
  // (score: squares your pawns came, captures, the win). The preview: the title's four bots race.
  ludorace: {
    play: { scene: 'Play', set: { level: 1, fast: true } },
    preview: { scene: 'Menu', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'medium',
    moods: ['chill', 'silly'],
    category: 'quiz',
    palette: ['#3B2618', '#8A5A36', '#FF5A5F', '#22B8A6', '#FFD23C', '#FBF3E4'],
  },
  // One round on the first table (five cards each) on a four-minute clock: someone going out or the
  // clock ends the run (score: 10 a card you play; going out adds 100 and the round's points). The
  // preview: the title's four bots play.
  colourcards: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Menu', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'medium',
    moods: ['silly', 'brainy'],
    category: 'quiz',
    palette: ['#3B2A6B', '#4A3584', '#F0544F', '#2D7DD2', '#FFE27A', '#FFFFFF'],
  },
  // The layouts in order on one three-minute clock (a level event between them, the points run on):
  // time up or a dead end ends the run. The preview: a bot clears the first layout by itself.
  mahjongmatch: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level' },
    score: 'score',
    length: 'medium',
    moods: ['chill', 'brainy'],
    category: 'quiz',
    palette: ['#123B32', '#185244', '#C8402F', '#FFF8E7', '#F6D98B', '#FFFFFF'],
  },
  // A game against Pip, the first rival, with twenty moves and four minutes on your clock: mate, being
  // mated, a draw, the move limit or the clock ends the run (score: material taken, a mate bonus). The
  // preview: the title's two rivals play each other.
  chessclub: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Menu', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'medium',
    moods: ['brainy'],
    category: 'quiz',
    palette: ['#2A1D17', '#5A3219', '#C8892E', '#F1E4C8', '#FFE08A', '#FFFFFF'],
  },
};
