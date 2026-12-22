/**
 * Swipe & Play feed setup of every example (settings.feed), one file per gallery section, by example id.
 * An example made from the gallery gets its entry; a game's own settings.feed, if it sets one, wins.
 *
 * What an entry says, and what the engine does with it in a feed build (src/runtime/feed.ts):
 *   play      where Play starts: straight into the game at level 1, never a menu
 *   preview   where the silent, self-playing card runs; autoplay 'taps' adds stand-in taps, 'none'
 *             means the game's own script plays it (it checks game.feed.mode === 'preview')
 *   results   the screens a round ends on: in a feed they never show; a won level with `next` true
 *             goes on to the next level (a level event), anything else ends the run (SAP.over)
 *   score     the variable the feed shows; verticalInput: the game is played with drags in any direction
 *             (drag mode: the feed holds still while it plays; every game that follows the finger, 2026-12-22)
 *   length, moods, category, palette: the catalog listing
 */
import type { FeedSettings, Project } from '../../core/schema';
import { PUZZLE_FEED } from './puzzle';
import { MERGE_FEED } from './merge';
import { ARCADE_FEED } from './arcade';
import { RUNNER_FEED } from './runner';
import { RACING_FEED } from './racing';
import { ACTION_FEED } from './action';
import { SPORTS_FEED } from './sports';
import { SIM_FEED } from './sim';
import { STRATEGY_FEED } from './strategy';
import { WORD_FEED } from './word';
import { BOARD_FEED } from './board';
import { CLASSIC_FEED } from './classic';
import { COLLECTION_FEED } from './collection';

export const EXAMPLE_FEED: Record<string, FeedSettings> = {
  ...PUZZLE_FEED, ...MERGE_FEED, ...ARCADE_FEED, ...RUNNER_FEED, ...RACING_FEED, ...ACTION_FEED, ...SPORTS_FEED,
  ...SIM_FEED, ...STRATEGY_FEED, ...WORD_FEED, ...BOARD_FEED, ...CLASSIC_FEED, ...COLLECTION_FEED,
};

/** Puts an example's feed setup on its project (a copy: the table is shared). */
export function withFeed(project: Project, id: string): Project {
  const f = EXAMPLE_FEED[id];
  if (f && !project.settings.feed) project.settings.feed = structuredClone(f);
  return project;
}
