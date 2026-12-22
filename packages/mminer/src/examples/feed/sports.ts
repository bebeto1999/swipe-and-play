/** Swipe & Play feed setup for the "sports" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const SPORTS_FEED: Record<string, FeedSettings> = {
  // One match to 11 is the run (its rules call End the run with your points). In a feed a tap swings
  // (the Feed swing script). The preview plays the match by itself: the player hits every shuttle it reaches.
  badminton: {
    play: { scene: 'Match' },
    preview: { scene: 'Match', autoplay: 'none' },
    score: 'playerScore',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['quick-reflex', 'aim'],
    category: 'timing',
    palette: ['#9ED8F5', '#2E9B62', '#F2B33D', '#8B6FE8', '#BDF3FA', '#14161B'],
  },
  // One match to 11 is the run (its rules call End the run with your points); DROP and LONG are taps.
  // The preview plays the match by itself (the Shot buttons script presses its own buttons).
  dropshot: {
    play: { scene: 'Match' },
    preview: { scene: 'Match', autoplay: 'none' },
    score: 'playerScore',
    length: 'medium',
    moods: ['rhythm', 'quick-reflex'],
    category: 'timing',
    palette: ['#2F9BF0', '#86D3FF', '#22B8F0', '#FF4D6D', '#FFD23F', '#FFFFFF'],
  },
  // One rack against the first opponent is the run (the Results screen ends it, no next table): the
  // score is your group's balls down, +1 for the 8. The preview is the title's table, two players by themselves.
  poolbreak: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Menu', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'potted',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['aim', 'chill'],
    category: 'physics',
    palette: ['#0C1A26', '#12283A', '#1F7A4D', '#5A3420', '#FFD23C', '#FFFFFF'],
  },
  // The six timed stages chain (each passed stage is a level, the points add up); a stage that misses
  // its target, or the last one, ends the run. The preview is the title's shooter scoring by itself.
  // The shot is the flick up from the ball (its speed sets the distance), so it keeps vertical input.
  hoopflick: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Menu', autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'score',
    verticalInput: true,
    length: 'medium',
    moods: ['aim', 'quick-reflex'],
    category: 'timing',
    palette: ['#0B1020', '#1F4FA8', '#FF8A1F', '#C98B4E', '#FFD23C', '#FFFFFF'],
  },
  // One game (four drives, week 1) is the run: the Results screen ends it with your points, no next week.
  // The preview is the title's game, played by itself. Plays, throws (touch the receiver, let go) and jukes are taps.
  gridiron: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Menu', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'youScore',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['quick-reflex', 'brainy'],
    category: 'timing',
    palette: ['#16301C', '#3E8E47', '#1F4FA8', '#B23A2E', '#FFD23C', '#F4F7F1'],
  },
  // The three group games are the run (feed only: the cup stops there): a won match chains to the next
  // (a level, goals add up); a draw or a loss ends it. The preview is the title's match, two computer players.
  bigheadsoccer: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Menu', autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'youScore',
    length: 'medium',
    moods: ['silly', 'quick-reflex'],
    category: 'physics',
    palette: ['#7FD3FF', '#A8E3FF', '#1F6FEB', '#4CAF50', '#FFD23C', '#FFFFFF'],
  },
  // The front nine (Meadow Isles) is the run, feed only: a holed hole chains to the next (a level; its
  // stars are its score, added up); ten strokes without holing out, or hole 9, ends it. The preview is the
  // title's computer golfer. Pulling back to aim and set the power is the game, so it keeps vertical input.
  minigolf: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Menu', autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'holeStars',
    verticalInput: true,
    length: 'medium',
    moods: ['aim', 'chill'],
    category: 'physics',
    palette: ['#5BB3EC', '#A8DBF7', '#2FB36E', '#2B7BD9', '#FFD23C', '#FFFFFF'],
  },
};
