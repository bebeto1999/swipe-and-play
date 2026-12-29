import type { Example } from '@sap/mminer/examples/types';
import { EXAMPLE_IMAGES } from '@sap/mminer/examples/images';
import { aiWorks } from '../../awake';

/** What a first screen shows of an example game: its name, its picture (or its colour while there is none) and 2D or 3D. */
export type ExampleCard = Pick<Example, 'id' | 'name' | 'mode' | 'color' | 'image'>;

/**
 * The example games as a short list (2026-12-28), in the engine's own order: the home screen and the project cards need no
 * more, and the games themselves are a file of 2.9 MB that a creator on a slow line waited for before seeing anything. They
 * come when they are asked for (`loadExamples`). A new example, name or colour goes here too: `test/start-light.test.ts`
 * holds the two equal.
 */
const LIST: Array<Omit<ExampleCard, 'image'>> = [
  { id: 'badminton', name: 'Shuttle Rush', mode: '3d', color: '#F2B33D' },
  { id: 'blockburst', name: 'Block Burst', mode: '3d', color: '#5B7CFA' },
  { id: 'runner', name: 'Sky Runner', mode: '2d', color: '#8CC1EC' },
  { id: 'puzzle', name: 'Colour Match', mode: '2d', color: '#8B6FE8' },
  { id: 'grainsort', name: 'Grain Sort', mode: '2d', color: '#E27D34' },
  { id: 'unscrew', name: 'Unscrew', mode: '3d', color: '#3D7BF5' },
  { id: 'mergekeep', name: 'Merge Keep', mode: '2d', color: '#58A77D' },
  { id: 'hauntedkeep', name: 'Haunted Keep', mode: '2d', color: '#6B4FA0' },
  { id: 'neonwave', name: 'Neon Wave', mode: '2d', color: '#FF3DCB' },
  { id: 'dropshot', name: 'Drop Shot', mode: '3d', color: '#22B8F0' },
  { id: 'holemuncher', name: 'Hole Muncher', mode: '3d', color: '#C98D55' },
  { id: 'lastsquad', name: 'Last Squad', mode: '3d', color: '#3D8BFF' },
  { id: 'collection', name: 'Midnight Parcel', mode: '2d', color: '#FF3DA6' },
  { id: 'tunnelglide', name: 'Tunnel Glide', mode: '3d', color: '#B44CFF' },
  { id: 'skysweep', name: 'Sky Sweep', mode: '2d', color: '#FFB020' },
  { id: 'followme', name: 'Follow Me', mode: '2d', color: '#FF7A59' },
  { id: 'heartmaze', name: 'Heart Maze', mode: '2d', color: '#FF4F8B' },
  { id: 'beatsteps', name: 'Beat Steps', mode: '2d', color: '#7A4DFF' },
  { id: 'wheelrush', name: 'Wheel Rush', mode: '3d', color: '#FF7A1A' },
  { id: 'blockdrop', name: 'Block Drop', mode: '2d', color: '#5B7CFF' },
  { id: 'crownswap', name: 'Crown Swap', mode: '2d', color: '#F5B82E' },
  { id: 'doubleup', name: 'Double Up', mode: '2d', color: '#A46BFF' },
  { id: 'poursort', name: 'Pour Sort', mode: '2d', color: '#4DB8FF' },
  { id: 'pinpull', name: 'Pin Pull', mode: '2d', color: '#FFB13D' },
  { id: 'fruitdrop', name: 'Fruit Drop', mode: '2d', color: '#FF7A45' },
  { id: 'tiletrio', name: 'Tile Trio', mode: '2d', color: '#2E8B57' },
  { id: 'shelfsort', name: 'Shelf Sort', mode: '2d', color: '#C24E7A' },
  { id: 'mergecafe', name: 'Merge Café', mode: '2d', color: '#E76F51' },
  { id: 'carjam', name: 'Car Jam', mode: '3d', color: '#FF7A1A' },
  { id: 'helixfall', name: 'Helix Fall', mode: '3d', color: '#FF5C8A' },
  { id: 'stacktower', name: 'Stack Tower', mode: '3d', color: '#FF6FA8' },
  { id: 'hoproad', name: 'Hop Road', mode: '3d', color: '#FF8A3D' },
  { id: 'paintgrab', name: 'Paint Grab', mode: '2d', color: '#E8385F' },
  { id: 'snakearena', name: 'Snake Arena', mode: '2d', color: '#2FD27A' },
  { id: 'railrush', name: 'Rail Rush', mode: '3d', color: '#FF5A4F' },
  { id: 'cliffdash', name: 'Cliff Dash', mode: '3d', color: '#E8833A' },
  { id: 'sneakylevel', name: 'Sneaky Level', mode: '2d', color: '#F7C548' },
  { id: 'beatcube', name: 'Beat Cube', mode: '2d', color: '#FF4FD8' },
  { id: 'swinghook', name: 'Swing Hook', mode: '2d', color: '#FF6B35' },
  { id: 'driveover', name: 'Drive Over', mode: '2d', color: '#E8423A' },
  { id: 'hillclimber', name: 'Hill Climber', mode: '2d', color: '#3FAE49' },
  { id: 'stuntbike', name: 'Stunt Bike', mode: '2d', color: '#FF7A1A' },
  { id: 'driftline', name: 'Drift Line', mode: '3d', color: '#FF4D5E' },
  { id: 'trafficrush', name: 'Traffic Rush', mode: '3d', color: '#FF8A1F' },
  { id: 'arrowhero', name: 'Arrow Hero', mode: '3d', color: '#2F9E5A' },
  { id: 'nightswarm', name: 'Night Swarm', mode: '2d', color: '#7A4CFF' },
  { id: 'yolkbattle', name: 'Yolk Battle', mode: '3d', color: '#FF9A3C' },
  { id: 'kartclash', name: 'Kart Clash', mode: '3d', color: '#FF5A4F' },
  { id: 'tankbrawl', name: 'Tank Brawl', mode: '2d', color: '#3D8BFF' },
  { id: 'poolbreak', name: 'Pool Break', mode: '2d', color: '#1F7A4D' },
  { id: 'hoopflick', name: 'Hoop Flick', mode: '3d', color: '#FF8A1F' },
  { id: 'gridiron', name: 'Gridiron Drive', mode: '2d', color: '#2E6B35' },
  { id: 'bigheadsoccer', name: 'Big Head Soccer', mode: '2d', color: '#1F6FEB' },
  { id: 'minigolf', name: 'Mini Golf', mode: '3d', color: '#2FB36E' },
  { id: 'pizzarush', name: 'Pizza Rush', mode: '3d', color: '#FF5A36' },
  { id: 'idlemine', name: 'Idle Mine', mode: '2d', color: '#FFB627' },
  { id: 'sunnyfarm', name: 'Sunny Farm', mode: '2d', color: '#5DBB3F' },
  { id: 'burgerstack', name: 'Burger Stack', mode: '2d', color: '#FF7A3D' },
  { id: 'cleanshine', name: 'Clean & Shine', mode: '2d', color: '#3FB8E8' },
  { id: 'cardclash', name: 'Card Clash', mode: '3d', color: '#4C6FFF' },
  { id: 'kingdomguard', name: 'Kingdom Guard', mode: '2d', color: '#3FA34D' },
  { id: 'popdefence', name: 'Pop Defence', mode: '2d', color: '#FF5C8A' },
  { id: 'snowoutpost', name: 'Snow Outpost', mode: '2d', color: '#5FB7E8' },
  { id: 'armymerge', name: 'Army Merge', mode: '3d', color: '#E0533D' },
  { id: 'wordwheel', name: 'Word Wheel', mode: '2d', color: '#7C6CFF' },
  { id: 'fiveletters', name: 'Five Letters', mode: '2d', color: '#3FAF6A' },
  { id: 'quizduel', name: 'Quiz Duel', mode: '2d', color: '#5B8CFF' },
  { id: 'numberplace', name: 'Number Place', mode: '2d', color: '#3D5AFE' },
  { id: 'brainbits', name: 'Brain Bits', mode: '2d', color: '#A77BFF' },
  { id: 'patience', name: 'Patience', mode: '2d', color: '#17714A' },
  { id: 'ludorace', name: 'Ludo Race', mode: '3d', color: '#C8553D' },
  { id: 'colourcards', name: 'Colour Cards', mode: '2d', color: '#F0544F' },
  { id: 'mahjongmatch', name: 'Mahjong Match', mode: '2d', color: '#2FA57A' },
  { id: 'chessclub', name: 'Chess Club', mode: '3d', color: '#8A5A2B' },
  { id: 'roadsweeper', name: 'Road Sweeper', mode: '2d', color: '#F2B705' },
  { id: 'bullrun', name: 'Bull Run', mode: '2d', color: '#D7263D' },
  { id: 'firecatch', name: 'Fire Catch', mode: '2d', color: '#E4572E' },
  { id: 'eggbasket', name: 'Egg Basket', mode: '2d', color: '#2A9D8F' },
  { id: 'brickblitz', name: 'Brick Blitz', mode: '2d', color: '#5B2A86' },
];
export const EXAMPLE_LIST: ExampleCard[] = LIST.map((e) => ({ ...e, image: EXAMPLE_IMAGES[e.id] }));

let games: Promise<Example[]> | null = null;
/** The example games themselves: fetched once, when the gallery opens or a game starts from one. A failed load is tried again. */
export function loadExamples(): Promise<Example[]> {
  games ??= import('@sap/mminer/examples').then((m) => m.EXAMPLES, (e) => { games = null; throw e; });
  return games;
}

/**
 * "Try again" for them. Some browsers remember a file that failed and never ask for it a second time, and after a release the
 * file has another name: then only loading the page again brings the games (the address keeps the screen, the draft slot the
 * draft). Not while the page itself would not come (the browser's own error page would take the studio's place), and not while
 * the AI works: its answer would be lost.
 */
export async function loadExamplesAgain(load = loadExamples, reload = () => window.location.reload()): Promise<Example[]> {
  try { return await load(); } catch (e) {
    const there = !aiWorks() && await fetch(window.location.pathname, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false);
    if (there && !aiWorks()) reload();
    throw e;
  }
}
