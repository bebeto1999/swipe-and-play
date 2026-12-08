/**
 * Examples in the "arcade" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/arcade/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { helixFallProject } from '../arcade/helixfall';
import { hopRoadProject } from '../arcade/hoproad';
import { paintGrabProject } from '../arcade/paintgrab';
import { snakeArenaProject } from '../arcade/snakearena';
import { stackTowerProject } from '../arcade/stacktower';

export const ARCADE_EXAMPLES: Example[] = [
  { id: 'helixfall', section: 'arcade', name: 'Helix Fall', blurb: '3D: drag to turn a helix tower so the ball drops through the gaps; dodge the red, chain drops into a fireball, clear fifteen levels.', mode: '3d', color: '#FF5C8A', make: helixFallProject, category: ['game'], genre: 'Arcade' },
  { id: 'stacktower', section: 'arcade', name: 'Stack Tower', blurb: '3D one-tap stacker: drop each sliding slab, slice off the overhang, chain perfect drops and build as high as you can.', mode: '3d', color: '#FF6FA8', make: stackTowerProject, category: ['game'], genre: 'Stacker' },
  { id: 'hoproad', section: 'arcade', name: 'Hop Road', blurb: '3D endless hopper: tap and swipe Mochi the cat across roads, rivers and railways; ride the logs, grab coins and keep ahead of the camera.', mode: '3d', color: '#FF8A3D', make: hopRoadProject, category: ['game'], genre: 'Hopper' },
  { id: 'paintgrab', section: 'arcade', name: 'Paint Grab', blurb: '2D territory battle: drag your square out of its land and loop back to paint everything you close in; cut rivals\' trails, keep yours safe, paint the target in eight levels.', mode: '2d', color: '#E8385F', make: paintGrabProject, category: ['game'], genre: 'Territory' },
  { id: 'snakearena', section: 'arcade', name: 'Snake Arena', blurb: '2D slither battle: steer with your finger, eat glowing orbs to grow, boost with a second finger and cut in front of rival snakes; reach the target length in eight rounds.', mode: '2d', color: '#2FD27A', make: snakeArenaProject, category: ['game'], genre: 'Snake' },
];
