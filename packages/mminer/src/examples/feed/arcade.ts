/** Swipe & Play feed setup for the "arcade" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const ARCADE_FEED: Record<string, FeedSettings> = {
  // Endless: a miss ends the run. The preview drops near the centre by itself, now and then a bit off.
  stacktower: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'short',
    moods: ['quick-reflex', 'chill'],
    category: 'timing',
    palette: ['#B9D8F2', '#DCEBF7', '#FF6FA8', '#3B4A6B', '#FFE27A', '#18203A'],
  },
  // Fifteen levels in one run (level events between them, the points add up); red ends it. The
  // preview turns the tower under the ball by itself.
  helixfall: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['quick-reflex', 'chill'],
    category: 'physics',
    palette: ['#1B2A5C', '#2F4C9A', '#3DA5FF', '#FF2D4A', '#FFD23C', '#E9F4FF'],
  },
  // Three levels of a minute in one run (a pass goes on, the balls eaten add up); time running out
  // short of half the floor, or level 3 done, ends it. The preview's hole glides from ball to ball by itself.
  holemuncher: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'eaten',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['chill', 'quick-reflex'],
    category: 'physics',
    palette: ['#FFE7C7', '#F3D9B1', '#C98D55', '#3B2414', '#FFC93C', '#2A160A'],
  },
  // The six tunnels in one run (a cleared tunnel goes on, the points add up); losing the third shield,
  // or the sixth tunnel done, ends it. The preview flies tunnel 1 by itself. Steering is a free drag
  // inside the tube (up and down as much as sideways): handle mode.
  tunnelglide: {
    play: { scene: 'Flight', set: { level: 1 } },
    preview: { scene: 'Flight', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'score',
    verticalInput: true,
    length: 'medium',
    moods: ['quick-reflex', 'aim'],
    category: 'runner',
    palette: ['#05010C', '#1B0B36', '#B44CFF', '#38E1FF', '#FFE066', '#F4F0FF'],
  },
  // The five songs in one run (a cleared song goes on, the points add up); an empty groove meter, or
  // the fifth song done, ends it. The preview taps song 1's arrows by itself, nearly always on the beat.
  beatsteps: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'score',
    length: 'medium',
    moods: ['rhythm', 'quick-reflex'],
    category: 'timing',
    palette: ['#0B0620', '#170B36', '#FF4FA3', '#35D6FF', '#FFE14D', '#FFFFFF'],
  },
  // Endless: a car, the water, a train or the camera catching up ends the run; the score is the
  // furthest row. The preview hops Mochi forward by itself, looking ahead at the traffic. In a feed
  // a tap hops forward and sideways swipes turn; the backward hop (a swipe down) is the feed's.
  hoproad: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['quick-reflex', 'silly'],
    category: 'runner',
    palette: ['#8BD86A', '#7ACB5B', '#FF8A3D', '#4B4F5C', '#FFE27A', '#2A1E1A'],
  },
  // Levels 1-3 in one run (a cleared level goes on, the painted % adds up); being cut off, or level 3
  // cleared, ends it. The preview loops out and home by itself. In a feed a tap points the square
  // (the floating stick still steers once a drag sets off sideways).
  paintgrab: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'painted',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['quick-reflex', 'brainy'],
    category: 'timing',
    palette: ['#B9C3DB', '#EEF2F8', '#E8385F', '#4D9BFF', '#FFD23C', '#2A3050'],
  },
  // Rounds 1 and 2 in one run (a cleared round goes on, the lengths add up); bumping a body or the rim,
  // the clock, or round 2 cleared ends it. The preview's snake steers itself by the rivals' brain.
  // Steering is a finger held where to go (a tap works too), so it is feed-safe as it is.
  snakearena: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'length',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['quick-reflex', 'chill'],
    category: 'timing',
    palette: ['#070915', '#1A2045', '#2FD27A', '#FF7AB6', '#FFD23C', '#FFFFFF'],
  },
};
