/** Swipe & Play feed setup for the "sim" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const SIM_FEED: Record<string, FeedSettings> = {
  // One day of 150 s in a new shop (no saved upgrades); the Results card at closing ends the run, scored by
  // customers served. A tap walks the chef there (sideways drags still steer). The preview is the title's bot chef.
  pizzarush: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'served',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['chill', 'quick-reflex'],
    category: 'timing',
    palette: ['#F6E7D0', '#E9D2B4', '#FF5A36', '#2E9E4F', '#FFD23F', '#3A2418'],
  },
  // A three-minute shift in a new mine (two shafts, no scrolling), scored by the cash earned; the shift clock
  // ends the run. The preview is the title's demo mine run by its managers.
  idlemine: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    score: 'earned',
    length: 'medium',
    moods: ['chill'],
    category: 'timing',
    palette: ['#8ED6FF', '#5B4636', '#FFB627', '#2FA36B', '#FFE066', '#3B2A20'],
  },
  // One farm day of two minutes (the clock runs four times as fast) on a new farm, scored by the XP earned;
  // sunset ends the run. The preview is the title's demo farmer at 8x.
  sunnyfarm: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    score: 'xp',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['chill'],
    category: 'timing',
    palette: ['#8CD066', '#6FB04E', '#5DBB3F', '#8B5A33', '#FFD23F', '#4A3420'],
  },
  // Days 1 to 3 in a row, straight into the shop (no kitchen upgrades); the day's takings add up. Three upset
  // customers in a day, or the third day done, end the run. The preview is the title's bot cook on day 3.
  burgerstack: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'cash',
    length: 'medium',
    moods: ['quick-reflex', 'silly'],
    category: 'timing',
    palette: ['#FFE3B8', '#F4E6D0', '#FF7A3D', '#B8733E', '#FFD23F', '#4A2B1A'],
  },
  // Jobs 1 to 4 in a row against the clock, paid in coins; running out of time, or the fourth job done, ends
  // the run. The preview is the title's demo: the hose washes the family car by itself.
  cleanshine: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level' },
    score: 'coins',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['chill'],
    category: 'timing',
    palette: ['#BFE6F5', '#7FB3C8', '#2F80ED', '#6B4A2B', '#FFD23F', '#18435A'],
  },
};
