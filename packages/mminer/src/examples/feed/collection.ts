/** Swipe & Play feed setup for the "collection" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const COLLECTION_FEED: Record<string, FeedSettings> = {
  // Four tap-and-hold chapters in a row (Jar Jam, Wobble Wire, Groove Gate, Duck Parade; a feed-only
  // script chains them with level events): a lost chapter or the fourth one ends the run at the Result
  // screen; the score is the points of every chapter played. The preview's bot taps out Jar Jam.
  collection: {
    play: { scene: 'Ch1', set: { story: false, feedStage: 1, feedBank: 0, runScore: 0 } },
    preview: { scene: 'Ch1', set: { story: false }, autoplay: 'none' },
    results: { screens: ['Result'] },
    score: 'runScore',
    length: 'medium',
    moods: ['quick-reflex', 'silly'],
    category: 'timing',
    palette: ['#0B0820', '#1D1250', '#FF3DA6', '#29E7FF', '#FFC23D', '#FFF3D6'],
  },
};
