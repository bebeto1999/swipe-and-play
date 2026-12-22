/** Swipe & Play feed setup for the "classic" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const CLASSIC_FEED: Record<string, FeedSettings> = {
  // Endless (Game A): the last of three lives ends the run. The preview's sweeper picks safe mess by himself.
  roadsweeper: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'medium',
    moods: ['quick-reflex', 'silly'],
    category: 'timing',
    palette: ['#F2B705', '#CDD5C0', '#1F3A93', '#3A4236', '#FFE066', '#1E241C'],
  },
  // Endless (Game A): the last of three lives ends the run. The preview taps the charging bulls by itself.
  bullrun: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'medium',
    moods: ['quick-reflex', 'silly'],
    category: 'timing',
    palette: ['#D7263D', '#CDD5C0', '#FFE9B8', '#3A4236', '#FFD23C', '#1E241C'],
  },
  // Endless (Game A): three missed jumpers end the run. The preview runs the sheet to each landing by itself.
  firecatch: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'medium',
    moods: ['rhythm', 'quick-reflex'],
    category: 'timing',
    palette: ['#E4572E', '#CDD5C0', '#FFF1D0', '#3A4236', '#FFD23C', '#1E241C'],
  },
  // Endless (Game A): three broken eggs end the run. The preview moves the basket under each egg by itself.
  eggbasket: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'medium',
    moods: ['rhythm', 'quick-reflex'],
    category: 'timing',
    palette: ['#2A9D8F', '#CDD5C0', '#FFF3C4', '#3A4236', '#FFE066', '#1E241C'],
  },
  // The first two boards in one run (a level event between them, the points add up); losing the last
  // ball or clearing board 2 ends it. The preview slides the paddle under the ball by itself.
  brickblitz: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['aim', 'chill'],
    category: 'physics',
    palette: ['#5B2A86', '#0E0B1A', '#FF4D6D', '#3AA0FF', '#FFE14A', '#FFFFFF'],
  },
};
