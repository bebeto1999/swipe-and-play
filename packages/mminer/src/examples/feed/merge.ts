/** Swipe & Play feed setup for the "merge" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const MERGE_FEED: Record<string, FeedSettings> = {
  // Endless: the jar filling up ends the run. The preview drops fruit on twins by itself.
  fruitdrop: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['chill', 'silly'],
    category: 'physics',
    palette: ['#FFE9CF', '#FFD9AE', '#FF7A45', '#B9784A', '#FFE066', '#7A4B2A'],
  },
  // Two tables back to back (rules chain them: no Results scene in a feed); a table without a star, or
  // the second one, ends the run; the score is every grain sorted. The preview pushes grains home by itself.
  grainsort: {
    play: { scene: 'Sort', set: { level: 1 } },
    preview: { scene: 'Sort', set: { level: 1 }, autoplay: 'none' },
    score: 'grainsSorted',
    verticalInput: true,
    length: 'medium',
    moods: ['chill', 'aim'],
    category: 'physics',
    palette: ['#201915', '#33281F', '#E27D34', '#6A963C', '#F2B33D', '#EFE9DA'],
  },
  // Four piles in one run (level events between them, the tiles cleared add up); a full tray ends it.
  // The preview taps free tiles whose twins are in the tray by itself.
  tiletrio: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 2 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'tilesCleared',
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'quiz',
    palette: ['#2E8B57', '#3DA06A', '#FF8A3D', '#6B3F1F', '#FFD166', '#FFFFFF'],
  },
  // Three shops in one run (level events between them, the points add up); closing time ends it. A tap
  // lifts a product and a tap on a shelf puts it there (no vertical drags). The preview follows the hints.
  shelfsort: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 2 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'quiz',
    palette: ['#3B2A4A', '#4A3560', '#FF7A59', '#7A4E2D', '#FFE066', '#FFFFFF'],
  },
  // One café day from a new café (nothing saved in a feed): the goal served or closing time ends the run;
  // the score is customers served. A tap picks an item up, the next tap merges, moves, serves or bins it.
  // The preview taps generators, merges toward the orders and serves by itself.
  mergecafe: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'served',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['chill', 'brainy'],
    category: 'story',
    palette: ['#F6E7D8', '#F2C6B4', '#E76F51', '#8C5A3C', '#FFE066', '#5A3A22'],
  },
  // Five lots in one run (level events between them, the cars out add up); the clock running out ends it.
  // The preview drives out free cars by itself, now and then bumping a blocked one.
  carjam: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 5 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'carsOut',
    length: 'medium',
    moods: ['brainy', 'quick-reflex'],
    category: 'quiz',
    palette: ['#8FD3FF', '#7CC26B', '#FF7A1A', '#3B404C', '#FFD23C', '#FFFFFF'],
  },
};
