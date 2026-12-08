/**
 * Examples in the "sports" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/sports/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { bigHeadSoccerProject } from '../sports/bigheadsoccer';
import { gridironProject } from '../sports/gridiron';
import { hoopFlickProject } from '../sports/hoopflick';
import { miniGolfProject } from '../sports/minigolf';
import { poolBreakProject } from '../sports/poolbreak';

export const SPORTS_EXAMPLES: Example[] = [
  {
    id: 'poolbreak', section: 'sports', name: 'Pool Break', mode: '2d', color: '#1F7A4D', make: poolBreakProject, category: ['game'], genre: 'Pool',
    blurb: '2D 8-ball pool in portrait: drag to aim with a guide that shows the first bounce, pull the cue back, add spin, and beat six computer players from a rookie to a shark with real fouls and ball in hand.',
  },
  {
    id: 'hoopflick', section: 'sports', name: 'Hoop Flick', mode: '3d', color: '#FF8A1F', make: hoopFlickProject, category: ['game'], genre: 'Basketball',
    blurb: '3D basketball flick: swipe up to shoot, bounce in off the rim and the glass, swish for 3, go ON FIRE for double points, and beat six timed stages where the hoop steps back, slides and rides up and down.',
  },
  {
    id: 'gridiron', section: 'sports', name: 'Gridiron Drive', mode: '2d', color: '#2E6B35', make: gridironProject, category: ['game'], genre: 'Football',
    blurb: 'Retro American football up a portrait field: pick a play, touch the open receiver to throw a leading pass, steer and juke past tacklers, kick field goals on 4th down, and win a six-week season.',
  },
  {
    id: 'bigheadsoccer', section: 'sports', name: 'Big Head Soccer', mode: '2d', color: '#1F6FEB', make: bigHeadSoccerProject, category: ['game'], genre: 'Soccer',
    blurb: '2D one-on-one football with huge heads: run, jump and kick from four thumb pads, head the bouncy ball, hit the crossbar, fill the bar for a flaming power shot, and win a six-round cup in 90-second matches.',
  },
  {
    id: 'minigolf', section: 'sports', name: 'Mini Golf', mode: '3d', color: '#2FB36E', make: miniGolfProject, category: ['game'], genre: 'Mini golf',
    blurb: '3D mini golf on islands in the sky: drag back to aim and set the power, bank off the rails, dodge sand, ride the slopes, time the windmills and the sliding gates, keep out of the water, and beat par on 18 holes in two courses.',
  },
];
