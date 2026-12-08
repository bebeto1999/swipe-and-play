/**
 * Examples in the "action" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/action/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { arrowHeroProject } from '../action/arrowhero';
import { nightSwarmProject } from '../action/nightswarm';
import { yolkBattleProject } from '../action/yolkbattle';
import { kartClashProject } from '../action/kartclash';
import { tankBrawlProject } from '../action/tankbrawl';

export const ACTION_EXAMPLES: Example[] = [
  { id: 'arrowhero', section: 'action', name: 'Arrow Hero', blurb: '3D archer: drag to dodge, let go to shoot. Clear rooms of slimes, mages and blobs, pick a skill after each, beat a boss every fifth room across three chapters.', mode: '3d', color: '#2F9E5A', make: arrowHeroProject, category: ['game'], genre: 'Shooter' },
  { id: 'nightswarm', section: 'action', name: 'Night Swarm', blurb: '2D survival: walk through a ten-minute night while your weapons fire on their own. Grab gems, level up, evolve weapons and beat the Night Lord at dawn.', mode: '2d', color: '#7A4CFF', make: nightSwarmProject, category: ['game'], genre: 'Shooter' },
  { id: 'yolkbattle', section: 'action', name: 'Yolk Battle', blurb: 'First-person egg shooter on a giant breakfast table: left thumb walks, drag to aim, crack the bot eggs hiding behind cereal boxes. First to the target wins.', mode: '3d', color: '#FF9A3C', make: yolkBattleProject, category: ['game'], genre: 'Shooter' },
  { id: 'kartclash', section: 'action', name: 'Kart Clash', blurb: 'Battle karts in an arena with ramps: drag to steer, grab item boxes for rockets, mines, shields and boosts. Most hits in three minutes wins.', mode: '3d', color: '#FF5A4F', make: kartClashProject, category: ['game'], genre: 'Battle' },
  { id: 'tankbrawl', section: 'action', name: 'Tank Brawl', blurb: 'Top-down tank duels in maze arenas: left thumb drives, right thumb aims and fires. Shells bounce off walls; grab triple shot, shields and speed. First to three rounds.', mode: '2d', color: '#3D8BFF', make: tankBrawlProject, category: ['game'], genre: 'Shooter' },
];
