import type { Example } from './types';
import { EXAMPLE_IMAGES } from './images';
import { withFeed } from './feed';
import { PUZZLE_EXAMPLES } from './sections/puzzle';
import { MERGE_EXAMPLES } from './sections/merge';
import { ARCADE_EXAMPLES } from './sections/arcade';
import { RUNNER_EXAMPLES } from './sections/runner';
import { RACING_EXAMPLES } from './sections/racing';
import { ACTION_EXAMPLES } from './sections/action';
import { SPORTS_EXAMPLES } from './sections/sports';
import { SIM_EXAMPLES } from './sections/sim';
import { STRATEGY_EXAMPLES } from './sections/strategy';
import { WORD_EXAMPLES } from './sections/word';
import { BOARD_EXAMPLES } from './sections/board';
import { CLASSIC_EXAMPLES } from './sections/classic';
import { badmintonProject } from './badminton';
import { runnerProject } from './runner';
import { puzzleProject } from './puzzle';
import { blockBurstProject } from './blockburst';
import { grainSortProject } from './grainsort';
import { unscrewProject } from './unscrew';
import { mergeKeepProject } from './mergekeep';
import { hauntedKeepProject } from './hauntedkeep';
import { neonWaveProject } from './neonwave';
import { dropShotProject } from './dropshot';
import { holeMuncherProject } from './holemuncher';
import { lastSquadProject } from './lastsquad';
import { midnightParcelProject } from './touchcollection';
import { tunnelGlideProject } from './tunnelglide';
import { skySweepProject } from './skysweep';
import { followMeProject } from './followme';
import { heartMazeProject } from './heartmaze';
import { beatStepsProject } from './beatsteps';
import { wheelRushProject } from './wheelrush';

export type { Example, ExampleSection } from './types';
export { SECTIONS } from './types';

const ALL: Example[] = [
  { id: 'badminton', section: 'sports', name: 'Shuttle Rush', blurb: '3D badminton against an opponent whose behaviour was written from a sentence.', mode: '3d', color: '#F2B33D', make: badmintonProject },
  { id: 'blockburst', section: 'puzzle', name: 'Block Burst', blurb: '3D block puzzle with bloom: drag pieces, burst lines, chain combos.', mode: '3d', color: '#5B7CFA', make: blockBurstProject },
  { id: 'runner', section: 'runner', name: 'Sky Runner', blurb: '2D endless runner: tap to jump, dodge spikes, grab coins.', mode: '2d', color: '#8CC1EC', make: runnerProject },
  { id: 'puzzle', section: 'puzzle', name: 'Colour Match', blurb: '2D puzzle: tap tiles until they all match.', mode: '2d', color: '#8B6FE8', make: puzzleProject },
  { id: 'grainsort', section: 'merge', name: 'Grain Sort', blurb: '2D calm sorting: steer chopsticks to push rice, lentils and beans into their own bowls.', mode: '2d', color: '#E27D34', make: grainSortProject },
  { id: 'unscrew', section: 'puzzle', name: 'Unscrew', blurb: '3D screw puzzle: spin screws out of a pegboard, watch the plates swing and tumble, match three in the tray.', mode: '3d', color: '#3D7BF5', make: unscrewProject },
  { id: 'mergekeep', section: 'strategy', name: 'Merge Keep', blurb: '2D merge tower defence: summon element towers, merge twins, hold the winding path.', mode: '2d', color: '#58A77D', make: mergeKeepProject },
  { id: 'hauntedkeep', section: 'action', name: 'Haunted Keep', blurb: '2D dark survival: hide in a torch-lit room, build crossbows, keep the door shut for ten nights.', mode: '2d', color: '#6B4FA0', make: hauntedKeepProject },
  { id: 'neonwave', section: 'runner', name: 'Neon Wave', blurb: '2D one-touch run: hold and let go to zig-zag a glowing dart past spikes and saws.', mode: '2d', color: '#FF3DCB', make: neonWaveProject },
  { id: 'dropshot', section: 'sports', name: 'Drop Shot', blurb: '3D badminton with two buttons: your player runs, you time DROP or LONG to wrong-foot the opponent.', mode: '3d', color: '#22B8F0', make: dropShotProject },
  { id: 'holemuncher', section: 'arcade', name: 'Hole Muncher', blurb: '3D: drag a hole across a wooden floor and swallow heaps of balls before the clock runs out.', mode: '3d', color: '#C98D55', make: holeMuncherProject },
  { id: 'lastsquad', section: 'action', name: 'Last Squad', blurb: '3D crowd shooter: steer your squad through + gates, mow down red crowds, topple the giant.', mode: '3d', color: '#3D8BFF', make: lastSquadProject },
  { id: 'collection', section: 'collection', name: 'Midnight Parcel', blurb: '2D story of twelve touch mini-games: a night courier races the clock to midnight. Tap, flick, puff, steer, balance, sail, dance, trace, fly, blast, lead, and a boss.', mode: '2d', color: '#FF3DA6', make: midnightParcelProject, category: ['collection'], genre: 'Mini-games' },
  { id: 'tunnelglide', section: 'arcade', name: 'Tunnel Glide', blurb: '3D: steer a glider down six twisting neon tunnels; dodge blades, walls and mines, thread the gold gates, then go endless.', mode: '3d', color: '#B44CFF', make: tunnelGlideProject, category: ['game'], genre: 'Flying' },
  { id: 'skysweep', section: 'action', name: 'Sky Sweep', blurb: '2D space shooter: drag to fly, power up with spread, shield and magnet, and take down six motherships.', mode: '2d', color: '#FFB020', make: skySweepProject, category: ['game'], genre: 'Shooter' },
  { id: 'followme', section: 'runner', name: 'Follow Me', blurb: '2D: lead a line of little blobs that copy your every move; tap to jump, hold to wait, and bring them all home across twelve levels.', mode: '2d', color: '#FF7A59', make: followMeProject, category: ['game'], genre: 'Platformer' },
  { id: 'heartmaze', section: 'puzzle', name: 'Heart Maze', blurb: '2D puzzle: draw one line through twelve mazes to the heart; grab gems, dodge sparks, beat the doors and the clock.', mode: '2d', color: '#FF4F8B', make: heartMazeProject, category: ['game'], genre: 'Puzzle' },
  { id: 'beatsteps', section: 'arcade', name: 'Beat Steps', blurb: '2D rhythm: tap four lanes on the beat through five songs, build combos, light FEVER and keep the dancers going.', mode: '2d', color: '#7A4DFF', make: beatStepsProject, category: ['game'], genre: 'Rhythm' },
  { id: 'wheelrush', section: 'racing', name: 'Wheel Rush', blurb: '3D kart race on a coast road: spin the on-screen wheel with your thumb, dodge traffic and cones, grab boosts, beat the clock and your ghost on six tracks.', mode: '3d', color: '#FF7A1A', make: wheelRushProject, category: ['game'], genre: 'Racing' },
  // The categorised examples (one list per gallery section, src/examples/sections/*.ts).
  ...PUZZLE_EXAMPLES, ...MERGE_EXAMPLES, ...ARCADE_EXAMPLES, ...RUNNER_EXAMPLES, ...RACING_EXAMPLES, ...ACTION_EXAMPLES,
  ...SPORTS_EXAMPLES, ...SIM_EXAMPLES, ...STRATEGY_EXAMPLES, ...WORD_EXAMPLES, ...BOARD_EXAMPLES, ...CLASSIC_EXAMPLES,
];

/** Every example; making one also puts its Swipe & Play feed setup on it (./feed). */
export const EXAMPLES: Example[] = ALL.map((ex) => ({ ...ex, make: () => withFeed(ex.make(), ex.id) }));

// Gallery pictures from scripts/capture-thumbs (src/examples/images.ts); an explicit `image` wins.
for (const ex of EXAMPLES) ex.image ??= EXAMPLE_IMAGES[ex.id];
