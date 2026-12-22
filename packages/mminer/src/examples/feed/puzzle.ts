/** Swipe & Play feed setup for the "puzzle" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const PUZZLE_FEED: Record<string, FeedSettings> = {
  // Endless: no piece that fits ends the run (the script calls the feed's over instead of the Game over
  // scene). A tap picks a piece and a tap on the board places it. The preview places pieces by itself.
  blockburst: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'quiz',
    palette: ['#07051C', '#3A1A78', '#4F7CFF', '#FF5FCB', '#FFD60A', '#FFFFFF'],
  },
  // A one-minute round: every solved board scores and a new one comes at once; the clock ends the run.
  // The preview taps its own way to solved boards, one after another.
  puzzle: {
    play: { scene: 'Puzzle' },
    preview: { scene: 'Puzzle', autoplay: 'none' },
    score: 'score',
    length: 'short',
    moods: ['brainy', 'quick-reflex'],
    category: 'quiz',
    palette: ['#1B1530', '#2A2340', '#8B6FE8', '#58A77D', '#F2B33D', '#FFFFFF'],
  },
  // The three levels in a row (a level event between them); a full tray ends the run, and so does the
  // last level. The score is the screws taken out. The preview taps free screws out of level 2 or 3.
  unscrew: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 2 }, autoplay: 'none' },
    score: 'moves',
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'physics',
    palette: ['#2A3340', '#26303C', '#3D8BFF', '#D9A56E', '#FFC424', '#FFFFFF'],
  },
  // Twelve mazes in a row (a level event between them); out of time or out of hearts ends the run. The
  // score is the stars of the run. Drawing the line needs drags every way: handle mode. The preview
  // draws its way through one of the early mazes, gem pockets included.
  heartmaze: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 2 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level' },
    score: 'totalStars',
    verticalInput: true,
    length: 'medium',
    moods: ['brainy', 'quick-reflex'],
    category: 'quiz',
    palette: ['#2C0A36', '#4A1550', '#FF3D8B', '#FF7EB3', '#FFC93C', '#FFFFFF'],
  },
  // Endless: no room for any piece ends the run. A tap picks a piece and a tap on the board places it
  // (dragging up would be the feed's swipe). The preview places pieces by itself.
  blockdrop: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'quiz',
    palette: ['#12183A', '#18205A', '#5B7CFF', '#FF5D73', '#FFD93D', '#FFFFFF'],
  },
  // The first three levels in a row (a level event between them, the points add up); out of moves ends
  // the run, and so does level three. The preview swaps gems by itself.
  crownswap: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'quiz',
    palette: ['#1A1446', '#2E2678', '#F5B82E', '#FF4D5E', '#4DA6FF', '#FFFFFF'],
  },
  // A two-minute round (the clock shows): time up, or a board with no move left, ends the run. Sideways
  // swipes slide, a tap on a side of the board slides that way. The preview slides by itself.
  doubleup: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'quiz',
    palette: ['#1B1830', '#2B2747', '#A46BFF', '#9EC5FF', '#F5C842', '#FFFFFF'],
  },
  // The first four levels in a row (a level event between them); the score is the stars of the run and
  // the fourth level ends it. The preview solves an early level by itself, pour by pour.
  poursort: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 2 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level' },
    score: 'totalStars',
    length: 'medium',
    moods: ['chill', 'brainy'],
    category: 'quiz',
    palette: ['#14203A', '#22355C', '#4DB8FF', '#FF4D5E', '#FFD93D', '#FFFFFF'],
  },
  // Twelve levels in a row (a level event between them, the gold adds up); lost or burnt gold ends the
  // run, and so does level twelve. The preview pulls the pins of an early level in the right order.
  pinpull: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 2 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'gold',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['brainy', 'silly'],
    category: 'physics',
    palette: ['#152038', '#22314F', '#FFD23F', '#A9DCFF', '#FF4A12', '#FFFFFF'],
  },
};
