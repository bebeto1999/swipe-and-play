/**
 * Examples in the "runner" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/runner/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { railRushProject } from '../runner/railrush';
import { cliffDashProject } from '../runner/cliffdash';
import { sneakyLevelProject } from '../runner/sneakylevel';
import { beatCubeProject } from '../runner/beatcube';
import { swingHookProject } from '../runner/swinghook';

export const RUNNER_EXAMPLES: Example[] = [
  {
    id: 'railrush', section: 'runner', name: 'Rail Rush', mode: '3d', color: '#FF5A4F', make: railRushProject, category: ['game'], genre: 'Endless runner',
    blurb: '3D endless rail-yard run: swipe between three tracks, jump barriers, roll under signs, run up ramps onto wagon roofs, dodge express trains, and grab magnets, jetpacks and hoverboards.',
  },
  {
    id: 'cliffdash', section: 'runner', name: 'Cliff Dash', mode: '3d', color: '#E8833A', make: cliffDashProject, category: ['game'], genre: 'Endless runner',
    blurb: '3D endless run along a stone path above the abyss: swipe to turn at the corners, jump the gaps, slide under branches, lean for edge coins and keep ahead of the rolling boulder.',
  },
  {
    id: 'sneakylevel', section: 'runner', name: 'Sneaky Level', mode: '2d', color: '#F7C548', make: sneakyLevelProject, category: ['game'], genre: 'Platformer',
    blurb: '2D trick platformer: hold ◀ ▶ and JUMP through twelve short levels where floors drop, spikes pop, ceilings fall and the door runs away; respawn at once and earn stars for fewer deaths.',
  },
  {
    id: 'beatcube', section: 'runner', name: 'Beat Cube', mode: '2d', color: '#FF4FD8', make: beatCubeProject, category: ['game'], genre: 'Rhythm runner',
    blurb: '2D rhythm run: a neon cube slides to six synth tracks; tap to jump, hold to keep jumping, and clear spikes, blocks, pads, rings and gravity portals, with checkpoints in practice mode.',
  },
  {
    id: 'swinghook', section: 'runner', name: 'Swing Hook', mode: '2d', color: '#FF6B35', make: swingHookProject, category: ['game'], genre: 'Swing',
    blurb: '2D rope swinging: hold anywhere to hook the nearest anchor, let go to fly and flip; bounce off pads and bumpers past walls and drifting hooks to the gate across twelve levels.',
  },
];
