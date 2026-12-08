/**
 * Examples in the "racing" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/racing/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { driveOverProject } from '../racing/driveover';
import { hillClimberProject } from '../racing/hillclimber';
import { stuntBikeProject } from '../racing/stuntbike';
import { driftLineProject } from '../racing/driftline';
import { trafficRushProject } from '../racing/trafficrush';

export const RACING_EXAMPLES: Example[] = [
  { id: 'driveover', section: 'racing', name: 'Drive Over', blurb: '2D: two pedals, one little buggy and twelve courses of seesaws, ferries, lifts, crumbling bridges and loops. Land on your roof and it is over.', mode: '2d', color: '#E8423A', make: driveOverProject, category: ['game'], genre: 'Driving' },
  { id: 'hillclimber', section: 'racing', name: 'Hill Climber', blurb: '2D: an endless jeep drive over growing hills. Mind the fuel, grab the cans, flip for coins and spend them on engine, springs, tyres and tank. Three stages, one of them on the Moon.', mode: '2d', color: '#3FAE49', make: hillClimberProject, category: ['game'], genre: 'Driving' },
  { id: 'stuntbike', section: 'racing', name: 'Stunt Bike', blurb: '2D: motocross against the clock. Lean, gas and brake over kickers, loops and crumbling bridges; barrels blow you back to the checkpoint and every landed flip takes a second off. Ten tracks.', mode: '2d', color: '#FF7A1A', make: stuntBikeProject, category: ['game'], genre: 'Driving' },
  { id: 'driftline', section: 'racing', name: 'Drift Line', blurb: '3D: one finger, endless corners. Hold to drift right, let go to drift left along a zig-zag road over the sky. Slide off and you fall. Coins buy grippier cars.', mode: '3d', color: '#FF4D5E', make: driftLineProject, category: ['game'], genre: 'Driving' },
  { id: 'trafficrush', section: 'racing', name: 'Traffic Rush', blurb: '3D: an endless highway, faster and faster. Drag to weave through the traffic, pass close for combos, drive the wrong way for double points. One-way and two-way roads, chase or bonnet camera.', mode: '3d', color: '#FF8A1F', make: trafficRushProject, category: ['game'], genre: 'Driving' },
];
