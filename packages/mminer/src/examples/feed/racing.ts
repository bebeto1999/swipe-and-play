/** Swipe & Play feed setup for the "racing" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const RACING_FEED: Record<string, FeedSettings> = {
  // Endless: off the road ends the run; the score is the distance. The preview drifts round the corners by itself.
  driftline: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    length: 'short',
    moods: ['quick-reflex', 'rhythm'],
    category: 'timing',
    palette: ['#6FC8FF', '#E2F6FF', '#FF4D5E', '#14284A', '#FFD23C', '#FFFFFF'],
  },
  // Six tracks in one run (a level event between them); the clock running out ends it. The score adds
  // up the % of each track driven. The preview races Harbour Rush, its own driver dodging the traffic.
  wheelrush: {
    play: { scene: 'Race', set: { level: 1 } },
    preview: { scene: 'Race', set: { level: 3 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'progressPct',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['quick-reflex', 'aim'],
    category: 'timing',
    palette: ['#5EB8F2', '#CFEFFF', '#FF7A1A', '#1F8FD6', '#FFD23C', '#FFFFFF'],
  },
  // Twelve courses in one run (a level event between them); landing on the roof or in a pit ends it.
  // The score adds up the % of each course driven. The preview drives Big Air by itself.
  driveover: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 11 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'progressPct',
    length: 'medium',
    moods: ['silly', 'quick-reflex'],
    category: 'physics',
    palette: ['#6EC6FF', '#DDF4FF', '#E8423A', '#4FBF4A', '#FFD23C', '#14161B'],
  },
  // Endless, on the stock jeep and the Meadow (no garage in a feed): the driver's head on the ground or
  // a dry tank ends the run; the score is the distance. The preview drives the hills by itself.
  hillclimber: {
    play: { scene: 'Play' },
    preview: { scene: 'Play', autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'distance',
    length: 'medium',
    moods: ['silly', 'chill'],
    category: 'physics',
    palette: ['#69C3FF', '#DDF4FF', '#3FAE49', '#8A5A33', '#FFD23C', '#14161B'],
  },
  // Ten tracks in one run (a level event between them); the clock running out on a track ends it (a
  // crash only costs time). The score adds up the % of each track ridden. The preview rides Grand Prix.
  stuntbike: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 10 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true },
    score: 'progressPct',
    length: 'medium',
    moods: ['quick-reflex', 'silly'],
    category: 'physics',
    palette: ['#2E3A87', '#F6A35C', '#FF7A1A', '#47357A', '#FFC93C', '#FFFFFF'],
  },
  // Endless, on the one-way road: a crash ends the run; the score is the points (distance and close
  // passes). The preview weaves through the traffic by itself.
  trafficrush: {
    play: { scene: 'Play', set: { mode: 'one' } },
    preview: { scene: 'Play', set: { mode: 'one' }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'short',
    moods: ['quick-reflex'],
    category: 'runner',
    palette: ['#7FC6F2', '#F4E6C8', '#FF8A1F', '#3A3F4B', '#7CFF6B', '#FFFFFF'],
  },
};
