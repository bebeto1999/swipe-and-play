/**
 * Examples in the "classic" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/classic/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { roadSweeperProject } from '../classic/roadsweeper';
import { bullRunProject } from '../classic/bullrun';
import { fireCatchProject } from '../classic/firecatch';
import { eggBasketProject } from '../classic/eggbasket';
import { brickBlitzProject } from '../classic/brickblitz';

export const CLASSIC_EXAMPLES: Example[] = [
  {
    id: 'roadsweeper', section: 'classic', name: 'Road Sweeper', mode: '2d', color: '#F2B705', make: roadSweeperProject, category: ['game'], genre: 'Handheld LCD',
    blurb: '2D pocket LCD game: tap the mess on a busy road and the sweeper steps out between the cars to clean it; skids are misses, cars squash; combos, gold coins, Game A and B.',
  },
  {
    id: 'bullrun', section: 'classic', name: 'Bull Run', mode: '2d', color: '#D7263D', make: bullRunProject, category: ['game'], genre: 'Handheld LCD',
    blurb: '2D pocket LCD game: a herd thunders across the square; tap the bulls that turn and charge at you to send them packing. Big bulls need two taps; combos, close calls, Game A and B.',
  },
  {
    id: 'firecatch', section: 'classic', name: 'Fire Catch', mode: '2d', color: '#E4572E', make: fireCatchProject, category: ['game'], genre: 'Handheld LCD',
    blurb: '2D pocket LCD game: people leap from a burning house; tap left, middle or right to move the jumping sheet and bounce them three times into the ambulance, on a beat that keeps speeding up.',
  },
  {
    id: 'eggbasket', section: 'classic', name: 'Egg Basket', mode: '2d', color: '#2A9D8F', make: eggBasketProject, category: ['game'], genre: 'Handheld LCD',
    blurb: '2D pocket LCD game: four hens, four chutes, one basket. Tap a corner to catch each egg as it rolls off the end; the beat keeps getting faster. Three cracked eggs and it is over.',
  },
  {
    id: 'brickblitz', section: 'classic', name: 'Brick Blitz', mode: '2d', color: '#5B2A86', make: brickBlitzProject, category: ['game'], genre: 'Brick breaker',
    blurb: '2D retro brick breaker on a pocket arcade: drag the paddle, aim off its edges, smash 24 boards of colour, silver, armoured and gold bricks; catch wide, multi-ball, slow and laser capsules.',
  },
];
