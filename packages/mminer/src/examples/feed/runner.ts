/** Swipe & Play feed setup for the "runner" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const RUNNER_FEED: Record<string, FeedSettings> = {
  // One attempt is one run: a crash or the finish line ends it (the score is the progress %, the
  // level's rules call End the run in a feed). The preview is the title's dart flying its own lane.
  neonwave: {
    play: { scene: 'Level', set: { attempts: 0 } },
    preview: { scene: 'Title', autoplay: 'none' },
    score: 'progress',
    length: 'short',
    moods: ['quick-reflex', 'rhythm'],
    category: 'runner',
    palette: ['#090420', '#1A0B3D', '#00E5FF', '#FF2E88', '#FFE14D', '#BFF8FF'],
  },
  // Endless: a spike ends the run (a feed-only rule calls End the run; no Results scene); the score is the
  // coins. The preview runner jumps the spikes by itself (feed-only rules) until the speed-ups catch it.
  runner: {
    play: { scene: 'Run' },
    preview: { scene: 'Run', autoplay: 'none' },
    score: 'score',
    length: 'short',
    moods: ['quick-reflex', 'silly'],
    category: 'runner',
    palette: ['#8CC1EC', '#DCEBF7', '#FF8A1F', '#58A77D', '#FFD27A', '#1E2A3A'],
  },
  // Levels chain from 1 (level events, the followers saved add up); a level without enough followers
  // home, or the last level, ends the run. The preview replays a winning line of taps on a random level.
  followme: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'saved',
    length: 'medium',
    moods: ['brainy', 'silly'],
    category: 'runner',
    palette: ['#9ED8F5', '#FFF4E4', '#FF7A59', '#6DBE45', '#FFD84D', '#3B2A1A'],
  },
  // Endless: a crash ends the run at the Results screen (the feed's end card); the score is the points.
  // Feed play: sideways swipes switch tracks, a tap high jumps, low rolls. The preview's look-ahead bot runs.
  railrush: {
    play: { scene: 'Run' },
    preview: { scene: 'Run', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'short',
    moods: ['quick-reflex'],
    category: 'runner',
    palette: ['#62BDF4', '#D6F0FF', '#FF5A4F', '#3DE0FF', '#FFD23C', '#141C30'],
  },
  // Endless: a fall or a crash ends the run at the Results screen; the score is the points. Feed play:
  // sideways swipes turn and lean, a tap high jumps, low slides. The preview's careful bot runs.
  cliffdash: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'short',
    moods: ['quick-reflex'],
    category: 'runner',
    palette: ['#9CCFCB', '#F4DDB0', '#E8833A', '#6E9A4A', '#FFD34A', '#28201A'],
  },
  // Levels chain from 1 (level events, the stars add up) with ten lives for the whole run (feed only): the
  // last life lost or the last level ends it. The preview replays a level's solution (after walking into
  // its first trap when holding right dies there).
  sneakylevel: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'stars',
    length: 'medium',
    moods: ['silly', 'brainy'],
    category: 'runner',
    palette: ['#1E1630', '#2E2248', '#F7C548', '#C9A2FF', '#FF6B6B', '#FFF6E6'],
  },
  // Levels chain from 1 (no practice; level events, the % adds up); one crash ends the run (feed only:
  // outside a feed it retries). The preview replays the taps that clear a random level.
  beatcube: {
    play: { scene: 'Play', set: { level: 1, practice: false } },
    preview: { scene: 'Play', set: { level: 1, practice: false }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'pct',
    length: 'medium',
    moods: ['rhythm', 'quick-reflex'],
    category: 'timing',
    palette: ['#0A0622', '#1E1840', '#FF4FD8', '#3DF2FF', '#FFE14D', '#FFFFFF'],
  },
  // Levels chain from 1 (level events, the stars add up); a fall ends the run (feed only: outside a feed
  // it retries), as does the last level. The preview swings along level 1 or 3 by itself (the title's bot).
  swinghook: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'stars',
    length: 'medium',
    moods: ['aim', 'quick-reflex'],
    category: 'physics',
    palette: ['#7EC8F2', '#FFF4E4', '#FF6B35', '#4CC85A', '#FFD84D', '#1D2142'],
  },
};
