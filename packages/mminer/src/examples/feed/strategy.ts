/** Swipe & Play feed setup for the "strategy" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const STRATEGY_FEED: Record<string, FeedSettings> = {
  // Eight waves in a feed (the keep holding them ends the run), or the keep falling sooner; the score
  // is the monsters defeated. The preview's bot summons towers and merges twins by itself.
  mergekeep: {
    play: { scene: 'Battle' },
    preview: { scene: 'Battle', autoplay: 'none' },
    score: 'kills',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'timing',
    palette: ['#2E5A3A', '#3F7A4E', '#58A77D', '#C8A27A', '#FFD54A', '#FFFFFF'],
  },
  // One match in the first arena (three minutes, overtime if tied): the Results screen ends the run;
  // the score is the damage done to the red towers. The preview: bots play both sides of a match.
  cardclash: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['brainy', 'quick-reflex'],
    category: 'timing',
    palette: ['#1E2747', '#6CC24A', '#3D7BFF', '#FF4B4B', '#FFD23C', '#FFFFFF'],
  },
  // The first map (six waves): holding it or the gate falling shows Results, which ends the run; the
  // score is 10 a raider beaten and 25 a life left on a win. The preview's bot builds, upgrades and
  // calls waves early by itself.
  kingdomguard: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'timing',
    palette: ['#69B548', '#4F9A3A', '#3FA34D', '#D9B67A', '#FFC93C', '#FFFFFF'],
  },
  // The first garden, cut to ten rounds that start by themselves: winning them or the balloons getting
  // through shows Results, which ends the run; the score is the balloons popped (every layer). The
  // preview's bot places and upgrades defenders by itself.
  popdefence: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'pops',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['chill', 'brainy'],
    category: 'timing',
    palette: ['#8BD36B', '#F5DEA3', '#FF5C8A', '#8E5BD6', '#FFE066', '#FFFFFF'],
  },
  // The first map (four days, a cold front on day three): surviving them, everyone freezing or the
  // furnace staying out shows Results, which ends the run; the score is 10 a survivor and 50 a day
  // survived. The preview's bot puts people to work, raises the furnace and builds huts by itself.
  snowoutpost: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'story',
    palette: ['#DCEBF5', '#C4D8E8', '#FF8A2B', '#3F7CC8', '#FFD25A', '#24384C'],
  },
  // The first five levels with a fresh army (the fifth brings the giant): a won battle goes on to the
  // next level (a level event), a lost one or the fifth ends the run; the score is 10 a foe beaten and
  // 100 a level won, kept across levels. The preview's bot buys, merges twins and presses FIGHT.
  armymerge: {
    play: { scene: 'Battle', set: { level: 1 } },
    preview: { scene: 'Battle', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level' },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['chill', 'brainy'],
    category: 'physics',
    palette: ['#8ECFFF', '#E2C48A', '#3D7BFF', '#E8423F', '#FFD23C', '#1A1E34'],
  },
};
