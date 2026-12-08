/**
 * Examples in the "puzzle" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/puzzle/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { blockDropProject } from '../puzzle/blockdrop';
import { crownSwapProject } from '../puzzle/crownswap';
import { doubleUpProject } from '../puzzle/doubleup';
import { pinPullProject } from '../puzzle/pinpull';
import { pourSortProject } from '../puzzle/poursort';

export const PUZZLE_EXAMPLES: Example[] = [
  { id: 'blockdrop', section: 'puzzle', name: 'Block Drop', blurb: '2D block puzzle: drag three pieces at a time onto an 8×8 board, clear rows and columns, chain streaks for big scores until nothing fits.', mode: '2d', color: '#5B7CFF', make: blockDropProject, category: ['game'], genre: 'Blocks' },
  { id: 'crownswap', section: 'puzzle', name: 'Crown Swap', blurb: '2D match-3: swap royal gems, make rockets, bombs and prisms, smash crates and crack ice through fifteen levels with limited moves.', mode: '2d', color: '#F5B82E', make: crownSwapProject, category: ['game'], genre: 'Match-3' },
  { id: 'doubleup', section: 'puzzle', name: 'Double Up', blurb: '2D number slider: swipe the 4×4 board, merge equal tiles and build up to 2048. One undo per game, best score saved.', mode: '2d', color: '#A46BFF', make: doubleUpProject, category: ['game'], genre: 'Numbers' },
  { id: 'poursort', section: 'puzzle', name: 'Pour Sort', blurb: '2D liquid sorting: tap a tube, tap another and watch it tilt and pour. Twenty levels from 3 to 12 colours, undo and one extra tube.', mode: '2d', color: '#4DB8FF', make: pourSortProject, category: ['game'], genre: 'Sorting' },
  { id: 'pinpull', section: 'puzzle', name: 'Pin Pull', blurb: '2D physics puzzle: drag pins out in the right order so the gold tumbles into the pot. Lava burns gold, water turns lava to stone. Twelve levels.', mode: '2d', color: '#FFB13D', make: pinPullProject, category: ['game'], genre: 'Physics' },
];
